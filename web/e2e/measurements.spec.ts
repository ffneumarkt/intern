import { randomBytes } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { authState, expect, removeItemWithHistory, test, tokenOf } from './fixtures.ts'

// The mask test: Dichtprüfung with a 15 second countdown and the
// Öffnungsdruck, entered as values with limits. The seeded Maskenprüfung asks for them.

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true })
// The native select of components/Field.tsx by its label (the page the user came from stays mounted, hence visible).
const select = (page: Page, label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true })
const leakCountdown = (page: Page) => page.locator('.ui-countdown')
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

async function createMask(request: APIRequestContext, name: string): Promise<string> {
  const headers = { Authorization: tokenOf('verwaltung') }
  const categories = await request.get('/api/collections/categories/records', {
    headers,
    params: { filter: 'name="Atemschutzmasken"', fields: 'id' },
  })
  const created = await request.post('/api/collections/items/records', {
    headers,
    data: {
      name,
      serial: '',
      barcode: `E2E-${randomBytes(6).toString('hex')}`,
      manufactured_on: '2020-01-01',
      note: '',
      status: 'active',
      category: (await categories.json()).items[0].id,
    },
  })
  expect(created.ok(), 'create item').toBe(true)
  return (await created.json()).id
}

test.describe('as pruefung', () => {
  test.use({ storageState: authState('pruefung') })

  test('records the readings, runs the countdown and shows them in the history', async ({ page, request }) => {
    const name = `E2E Messwerte ${randomBytes(3).toString('hex')}`
    const id = await createMask(request, name)
    try {
      await page.goto(`/material/geraete/${id}/pruefung`)
      await expect(select(page, 'Prüfart').locator('option:checked')).toHaveText('Maskenprüfung')
      await expect(page.getByText('Dichtprüfung', { exact: true })).toBeVisible()

      await expect(page.getByText(/Dichtstopfen/)).toBeVisible()

      // The countdown runs in real time; here it only has to start and show the seconds left.
      await leakCountdown(page).getByRole('button', { name: '15 s starten' }).click()
      await expect(leakCountdown(page).getByRole('timer')).toHaveText(/^(15|14) s$/)
      await expect(leakCountdown(page).getByRole('button', { name: 'Anhalten' })).toBeVisible()

      await page.getByRole('button', { name: 'Druck nach 15 s +0,5' }).click()
      await page.getByRole('button', { name: 'Öffnungsdruck +0,1' }).click()
      await expect(field(page, 'Druck nach 15 s (mbar)')).toHaveValue('-9,5')
      await page.screenshot({ path: test.info().outputPath('quick-entry.png'), fullPage: true })
      await expect(page.getByText('Nach 15 s noch -9,5 mbar ✓')).toBeVisible()
      await expect(page.getByText('Öffnungsdruck 5,1 mbar ✓')).toBeVisible()
      await expect(select(page, 'Ergebnis').locator('option:checked')).toHaveText('Bestanden')

      await page.getByRole('button', { name: 'Speichern' }).click()
      await expect(heading(page, 'Fällig')).toBeVisible()
      await page.goto(`/material/geraete/${id}?ansicht=verlauf`)
      await expect(page.getByText(/Dichtheit -10 → -9,5 mbar \(Verlust 0,5\), Öffnungsdruck 5,1 mbar/)).toBeVisible()
      await expect(page.getByText('Maskenprüfung: bestanden')).toBeVisible()
    } finally {
      await removeItemWithHistory(request, id)
    }
  })

  test('ends the countdown with Beenden, next to the start button', async ({ page, request }) => {
    const name = `E2E Messwerte ${randomBytes(3).toString('hex')}`
    const id = await createMask(request, name)
    try {
      await page.goto(`/material/geraete/${id}/pruefung`)
      await expect(leakCountdown(page).getByRole('button', { name: 'Beenden' })).toHaveCount(0)
      // Nothing below the countdown moves: not on the start, and not when the time is up.
      const height = () => leakCountdown(page).evaluate((element) => element.getBoundingClientRect().height)
      const before = await height()
      await leakCountdown(page).getByRole('button', { name: '15 s starten' }).click()
      await expect(leakCountdown(page).getByRole('button', { name: 'Beenden' })).toBeVisible()
      expect(await height()).toBe(before)
      // Paused, the seconds stand still.
      await leakCountdown(page).getByRole('button', { name: 'Anhalten' }).click()
      const left = await leakCountdown(page).getByRole('timer').textContent()
      await page.waitForTimeout(1500)
      await expect(leakCountdown(page).getByRole('timer')).toHaveText(left!)
      await leakCountdown(page).getByRole('button', { name: 'Fortsetzen' }).click()
      await expect(leakCountdown(page).getByRole('timer')).toHaveText('0 s', { timeout: 20_000 })
      await expect(leakCountdown(page)).toHaveText('0 s')
      expect(await height()).toBe(before)

      // At 0 it can be started again.
      const start = leakCountdown(page).getByRole('button', { name: '15 s starten' })
      const end = leakCountdown(page).getByRole('button', { name: 'Beenden' })
      await expect(start).toBeVisible()
      await expect(end).toBeVisible()
      // Side by side, not stacked.
      const [a, b] = [await start.boundingBox(), await end.boundingBox()]
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(2)
      expect(b!.x).toBeGreaterThan(a!.x + a!.width - 1)
      await page.screenshot({ path: test.info().outputPath('countdown-running.png') })

      await end.click()
      await expect(leakCountdown(page).getByRole('timer')).toHaveText('15 s')
      await expect(leakCountdown(page).getByRole('button', { name: '15 s starten' })).toBeVisible()
      await expect(leakCountdown(page).getByRole('button', { name: 'Beenden' })).toHaveCount(0)
    } finally {
      await removeItemWithHistory(request, id)
    }
  })

  test('suggests Mangel for a reading outside the limits and asks for all values', async ({ page, request }) => {
    const name = `E2E Messwerte ${randomBytes(3).toString('hex')}`
    const id = await createMask(request, name)
    try {
      await page.goto(`/material/geraete/${id}/pruefung`)
      // Untouched defaults are saved only after a question.
      await page.getByRole('button', { name: 'Speichern' }).click()
      await expect(page.getByText('Werte unverändert übernehmen?')).toBeVisible()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Abbrechen' }).click()

      await field(page, 'Druck nach 15 s (mbar)').fill('')
      await page.getByRole('button', { name: 'Speichern' }).click()
      await expect(page.getByText('Bitte alle Messwerte eintragen.')).toBeVisible()

      await field(page, 'Druck nach 15 s (mbar)').fill('-5')
      await field(page, 'Öffnungsdruck (mbar)').fill('8,5')
      await expect(page.getByText('Nach 15 s nur noch -5 mbar: undicht (höchstens auf -8 mbar)')).toBeVisible()
      await expect(page.getByText('Öffnungsdruck 8,5 mbar: zu hoch (höchstens 8 mbar)')).toBeVisible()
      await expect(select(page, 'Ergebnis').locator('option:checked')).toHaveText('Mangel')
    } finally {
      await removeItemWithHistory(request, id)
    }
  })
})
