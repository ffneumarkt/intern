import { randomBytes } from 'node:crypto'
import { authState, expect, removeItemWithHistory, test, tokenOf } from './fixtures.ts'

// The guided test of a Lungenautomat: three parts with their own countdowns; the readings are stored by name.

test.describe('as pruefung', () => {
  test.use({ storageState: authState('pruefung') })

  test('records the three parts and shows them in the history', async ({ page, request }) => {
    const headers = { Authorization: tokenOf('verwaltung') }
    const categories = await request.get('/api/collections/categories/records', { headers, params: { filter: 'name="Lungenautomaten"', fields: 'id' } })
    const created = await request.post('/api/collections/items/records', {
      headers,
      data: { name: `E2E LA ${randomBytes(3).toString('hex')}`, status: 'active', category: (await categories.json()).items[0].id },
    })
    expect(created.ok(), 'create item').toBe(true)
    const { id } = await created.json()
    try {
      await page.goto(`/material/geraete/${id}/pruefung`)
      await expect(page.getByRole('timer')).toHaveText(['60 s', '60 s', '15 s'])
      const countdown = page.getByRole('group', { name: 'Countdown: Statischer Überdruck' })
      await countdown.getByRole('button', { name: '15 s starten' }).click()
      await expect(countdown.getByRole('button', { name: 'Anhalten' })).toBeVisible()

      await page.getByLabel('Druck nach 60 s (mbar)', { exact: true }).fill('7,1')
      await page.getByRole('button', { name: 'Überdruck nach 15 s −0,1' }).click()
      await expect(page.getByText('Änderung 0,1 mbar ✓')).toBeVisible()
      await page.setViewportSize({ width: 390, height: 2900 })
      await page.screenshot({ path: test.info().outputPath('regulator.png') })
      await page.getByRole('button', { name: 'Speichern' }).click()

      await expect(page.getByRole('heading', { name: 'Fällig' })).toBeVisible()
      await page.goto(`/material/geraete/${id}?ansicht=verlauf`)
      await expect(page.getByText(/Ohne Mitteldruck 7,5 → 7,1 mbar, mit Mitteldruck 0 → 0 mbar, Überdruck 2,5 → 2,4 mbar/)).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })
})
