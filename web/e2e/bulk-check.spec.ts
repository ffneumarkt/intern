import { randomBytes } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'
import { authState, expect, removeItemWithHistory, test, tokenOf } from './fixtures.ts'

// The Trägerplatten are checked by an outside company all at once: one page records them together.

const headers = { Authorization: tokenOf('verwaltung') }

async function idOf(request: APIRequestContext, collection: string, name: string): Promise<string> {
  const found = await request.get(`/api/collections/${collection}/records`, { headers, params: { filter: `name="${name}"`, fields: 'id' } })
  return (await found.json()).items[0].id
}

test.describe('as pruefung', () => {
  test.use({ storageState: authState('pruefung') })

  test('records the plates of a truck together and leaves them on it', async ({ page, request }) => {
    const category = await idOf(request, 'categories', 'Trägerplatten')
    const location = await idOf(request, 'locations', 'LAST')
    const prefix = `E2E Platte ${randomBytes(3).toString('hex')}`
    const ids: string[] = []
    try {
      for (const n of [1, 2]) {
        const created = await request.post('/api/collections/items/records', {
          headers,
          data: { name: `${prefix}-${n}`, barcode: `${prefix}-${n}`, status: 'active', category, location },
        })
        expect(created.ok(), 'create item').toBe(true)
        ids.push((await created.json()).id)
      }

      await page.goto(`/material/kategorien/${category}`)
      await page.getByRole('link', { name: 'Sammelprüfung' }).click()
      // Only the two of this test are shown, so „Alle“ ticks just them.
      await page.getByLabel('Gerät suchen').fill(prefix)
      await expect(page.getByRole('checkbox')).toHaveCount(2)
      await page.getByRole('button', { name: 'Alle in LAST auswählen' }).click()
      await page.getByLabel('Gerät suchen').fill('')
      await expect(page.getByRole('region', { name: 'RLF' })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath('bulk-check.png'), fullPage: true })
      await page.getByRole('button', { name: '2 Geräte als bestanden speichern' }).click()

      await expect(page.getByRole('heading', { name: 'Trägerplatten' })).toBeVisible()
      for (const id of ids) {
        const checks = await request.get('/api/collections/checks/records', { headers, params: { filter: `item="${id}"` } })
        expect((await checks.json()).items.map((c: { result: string }) => c.result)).toEqual(['passed'])
        const item = await request.get(`/api/collections/items/records/${id}`, { headers })
        expect((await item.json()).location).toBe(location)
      }
    } finally {
      for (const id of ids) await removeItemWithHistory(request, id)
    }
  })
})
