import { authState, expect, test } from './fixtures.ts'

test.describe('signed in with the use level', () => {
  test.use({ storageState: authState('verwendung') })

  test('shows all four tabs', async ({ page }) => {
    await page.goto('/')
    for (const name of ['Start', 'Beförderungspapier', 'Material', 'Einstellungen']) {
      await expect(page.getByRole('navigation', { name: 'Hauptmenü' }).getByRole('link', { name }), name).toBeVisible()
    }
  })

  test('shows the vehicles with a target on Start and leads to one and back', async ({ page }) => {
    await page.goto('/')
    const rlf = page.getByRole('region', { name: 'RLF', exact: true })
    await expect(rlf).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('start.png'), fullPage: true })
    await rlf.getByRole('link', { name: 'RLF', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Im Fahrzeug: Atemschutzmasken' })).toBeVisible()
    await page.getByRole('button', { name: 'Zurück' }).click()
    await expect(rlf).toBeVisible()
  })

  test('lists what a use left to do first, then what is due by urgency', async ({ page }) => {
    await page.goto('/material/faellig')
    await expect(page.getByRole('heading', { name: 'Fällig', exact: true })).toBeVisible()
    const rows = page.getByRole('region', { name: 'Fällige Geräte' }).locator('.item-row')
    // The seed's Maske 08 was used today and is not washed yet.
    await expect(rows.first()).toHaveAttribute('data-state', 'care')
    const states = await rows.evaluateAll((all) => all.map((r) => r.getAttribute('data-state')))
    const order = ['care', 'overdue', 'dueToday', 'dueSoon']
    expect(states).toEqual([...states].sort((a, b) => order.indexOf(a!) - order.indexOf(b!)))
    expect(new Set(states)).toEqual(new Set(order))
  })
})

test.describe('signed in without any level', () => {
  test.use({ storageState: authState('keine') })

  test('says that no category is shared', async ({ page }) => {
    await page.goto('/material')
    await expect(page.getByText('Noch keine Kategorie freigegeben.')).toBeVisible()
  })
})
