import { randomBytes } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { authState, expect, removeItemWithHistory, test, tokenOf, viennaToday } from './fixtures.ts'

// Bestand by vehicle: an unusable mask on a truck is flagged, and one tap takes it to the workshop.

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

async function maskOnRlf(request: APIRequestContext, name: string): Promise<string> {
  const headers = { Authorization: tokenOf('verwaltung') }
  const one = async (collection: string, filter: string) =>
    (await (await request.get(`/api/collections/${collection}/records`, { headers, params: { filter, fields: 'id' } })).json()).items[0].id as string
  const category = await one('categories', 'name="Atemschutzmasken"')
  const created = await request.post('/api/collections/items/records', {
    headers,
    data: {
      name,
      serial: '',
      barcode: `E2E-${randomBytes(6).toString('hex')}`,
      manufactured_on: '2020-01-01',
      note: '',
      status: 'active',
      variant: '5-Punkt',
      category,
      location: await one('locations', 'name="RLF"'),
    },
  })
  expect(created.ok(), 'create item').toBe(true)
  return (await created.json()).id
}

// A failed check makes the mask defective: it must not be used and counts as missing.
async function markDefective(request: APIRequestContext, itemId: string) {
  const headers = { Authorization: tokenOf('verwaltung') }
  const me = JSON.parse(Buffer.from(tokenOf('verwaltung').split('.')[1], 'base64url').toString()).id as string
  const types = await request.get('/api/collections/check_types/records', { headers, params: { filter: 'name="Maskenprüfung"', fields: 'id' } })
  const check = await request.post('/api/collections/checks/records', {
    headers,
    data: { item: itemId, check_type: (await types.json()).items[0].id, date: viennaToday(), result: 'defect', note: 'E2E', performed_by: me },
  })
  expect(check.ok(), 'record defect').toBe(true)
}

test.describe('as verwendung', () => {
  test.use({ storageState: authState('verwendung') })

  test('finds an item in Bestand by typing', async ({ page }) => {
    await page.goto('/material/bestand')
    await page.getByLabel('Gerät suchen').fill('M-002')
    await expect(page.getByRole('region', { name: 'Suchergebnisse' }).getByRole('heading')).toHaveText(['Maske 02'])
    await page.getByLabel('Gerät suchen').press('Enter')
    await expect(page.getByText('Fälligkeiten')).toBeVisible()
  })

  test('opens Fällig from a notification link', async ({ page, request }) => {
    const name = `E2E Link ${randomBytes(3).toString('hex')}`
    const id = await maskOnRlf(request, name)
    try {
      await page.goto(`/material?geraete=${id}`)
      await expect(page).toHaveURL(new RegExp(`/material/faellig\\?geraete=${id}$`))
      await expect(page.getByRole('region', { name: 'Fällige Geräte' }).getByText(name)).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })

  test('flags a defective mask on a vehicle and takes it to the workshop', async ({ page, request }) => {
    const name = `E2E Bestand ${randomBytes(3).toString('hex')}`
    const id = await maskOnRlf(request, name)
    try {
      await markDefective(request, id)
      await page.goto('/material')
      await expect(heading(page, 'Bestand')).toBeVisible()
      const rlf = page.getByRole('region', { name: 'RLF', exact: true })
      await expect(rlf.getByText(/überfällig oder defekt im Fahrzeug/)).toBeVisible()

      await rlf.getByRole('link', { name: 'RLF', exact: true }).click()
      await expect(heading(page, 'RLF')).toBeVisible()
      const here = page.getByRole('region', { name: 'Im Fahrzeug: Atemschutzmasken' })
      const row = here.locator('[data-slot="row"]').filter({ hasText: name })
      await row.getByRole('button', { name: 'In Werkstatt' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Verschieben' }).click()
      await expect(row).toHaveCount(0)

      await page.goto(`/material/geraete/${id}`)
      await expect(page.getByText('Standort: AS-Werkstatt')).toBeVisible()
      await page.getByRole('tab', { name: 'Verlauf' }).click()
      await expect(page.getByText('Umgelagert: RLF → AS-Werkstatt')).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })
})
