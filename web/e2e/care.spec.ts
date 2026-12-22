import { randomBytes } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'
import { authState, expect, removeItemWithHistory, test, tokenOf, viennaToday } from './fixtures.ts'

// A used mask is washed, dries for a day and is then ready for its check (the seed gives masks these steps).

const headers = () => ({ Authorization: tokenOf('verwendung') })
const me = () => JSON.parse(Buffer.from(tokenOf('verwendung').split('.')[1], 'base64url').toString()).id as string

const dayBefore = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`

async function usedMask(request: APIRequestContext, name: string, date: string): Promise<string> {
  const admin = { Authorization: tokenOf('verwaltung') }
  const one = async (collection: string, filter: string) =>
    (await (await request.get(`/api/collections/${collection}/records`, { headers: admin, params: { filter, fields: 'id' } })).json()).items[0].id as string
  const created = await request.post('/api/collections/items/records', {
    headers: admin,
    data: {
      name, serial: '', barcode: `E2E-${randomBytes(6).toString('hex')}`, manufactured_on: '2020-01-01', note: '',
      status: 'active', variant: '5-Punkt', category: await one('categories', 'name="Atemschutzmasken"'),
      location: await one('locations', 'name="RLF"'),
    },
  })
  expect(created.ok(), 'create item').toBe(true)
  const id = (await created.json()).id as string
  const use = await request.post('/api/collections/uses/records', {
    headers: headers(),
    data: { item: id, date, kind: 'exercise', recorded_by_name: 'E2E', note: '', created_by: me() },
  })
  expect(use.ok(), 'record use').toBe(true)
  return id
}

test.describe('as verwendung', () => {
  test.use({ storageState: authState('verwendung') })

  test('washes a used mask and sees it dry', async ({ page, request }) => {
    const name = `E2E Pflege ${randomBytes(3).toString('hex')}`
    const id = await usedMask(request, name, viennaToday())
    try {
      await page.goto(`/material/faellig?geraete=${id}`)
      const row = page.getByRole('region', { name: 'Fällige Geräte' }).locator('[data-slot="row"]').filter({ hasText: name })
      await expect(row.getByText('Zu waschen')).toBeVisible()
      await row.getByRole('button', { name: 'Gewaschen' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Gewaschen' }).click()
      const tomorrow = new Date(`${viennaToday()}T00:00:00Z`)
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
      await expect(row.getByText(`Trocknet bis ${dayMonth(tomorrow.toISOString().slice(0, 10))}`)).toBeVisible()
      await expect(row.getByRole('button')).toHaveCount(0)

      await page.goto(`/material/geraete/${id}?ansicht=verlauf`)
      await expect(page.getByText('Gewaschen', { exact: true })).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })

  test('records a use as washed, so the mask dries at once', async ({ page, request }) => {
    const name = `E2E Verwendet ${randomBytes(3).toString('hex')}`
    const id = await usedMask(request, name, dayBefore(viennaToday()))
    try {
      await page.goto(`/material/verwendung?geraet=${id}`)
      await expect(page.getByLabel('Umfang').locator('option:checked')).toHaveText('Verwendung + Gewaschen')
      await page.getByRole('button', { name: 'Speichern' }).click()
      await expect(page.getByRole('heading', { name: 'Bestand' })).toBeVisible()
      await page.goto(`/material/geraete/${id}`)
      await expect(page.getByText(/^Trocknet bis/)).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })

  test('shows a mask washed yesterday as ready for its check', async ({ page, request }) => {
    const name = `E2E Bereit ${randomBytes(3).toString('hex')}`
    const yesterday = dayBefore(viennaToday())
    const id = await usedMask(request, name, yesterday)
    try {
      const care = await request.post('/api/collections/care/records', {
        headers: headers(),
        data: { item: id, step: 'waschen', date: yesterday, done_by: me() },
      })
      expect(care.ok(), 'record care').toBe(true)
      await page.goto(`/material/geraete/${id}`)
      await expect(page.getByText('Zu prüfen', { exact: true })).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })
})
