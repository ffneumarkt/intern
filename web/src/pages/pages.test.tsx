import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { today } from '../today'
import { paths } from '../routes'
import { levelsFailing, levelsHeld, signInAs, type Level } from '../test/fakeAuth'
import { calls, data, failing } from '../test/fakeMaterial'
import { alertButton, choose, findIon, ionButton, ionChip, ionItem, ionSegmentButton, ionSelect, ionTab, ionToggle, selectedText, typeInto } from '../test/ionic'
import { notificationState } from '../test/fakeNotifications'
import { pushState } from '../test/fakePush'
import { scanCode, scannerActive, scannerStarted } from '../test/fakeScanner'

vi.mock('../api/admin', () => import('../test/fakeAdmin'))
vi.mock('../api/auth', () => import('../test/fakeAuth'))
vi.mock('../api/material', () => import('../test/fakeMaterial'))
vi.mock('../api/notifications', () => import('../test/fakeNotifications'))
vi.mock('../api/passkeys', () => import('../test/fakePasskeys'))
vi.mock('../api/push', () => import('../test/fakePush'))
vi.mock('../components/Scanner', () => import('../test/fakeScanner'))

function renderAt(path: string, level: Level) {
  signInAs(level)
  return render(<App initialPath={path} />)
}

const button = ionButton

// Only Date is faked, so waitFor and the app's own timers keep running.
function pinToday(date: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${date}T12:00:00Z`) })
}

afterEach(() => {
  vi.useRealTimers()
})

const historyNotice = 'Gerät hat einen Verlauf und kann nicht gelöscht, nur ausgeschieden werden.'
const offlineNotice = 'Keine Verbindung. Die Materialverwaltung braucht eine Internetverbindung.'

async function scan(code: string) {
  const input = await screen.findByLabelText('Code manuell eingeben')
  typeInto(input, code)
  fireEvent.submit(input)
}

describe('locations in the lists', () => {
  const visibleNames = () => [...document.querySelectorAll('[data-slot="row"].item-row h2')].map((h) => h.textContent)

  it('shows where an item is in its row', async () => {
    renderAt(paths.materialDue, 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(ionItem('Maske 01')).toHaveTextContent('AS-Werkstatt')
    expect(ionItem('Maske 03')).toHaveTextContent('RLF')
    expect(ionItem('LA 01')).toHaveTextContent('RLF')
  })

  it('has no location filter on the due list, only on the category pages', async () => {
    renderAt(paths.materialDue, 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(document.querySelector('[aria-label="Standort"]')).toBeNull()
    expect(ionChip('RLF')).toBeNull()
    // The category chips are still there.
    expect(ionChip('Atemschutzmasken')).not.toBeNull()
  })

  describe('filter on the category page', () => {
    it('lists the masks that are in the chosen location', async () => {
      renderAt(paths.category('masken'), 'use')
      await screen.findByText('Maske 01')
      fireEvent.click(ionChip('RLF')!)
      await waitFor(() => expect(visibleNames().sort()).toEqual(['Maske 03', 'Maske 04']))
    })

    it('does not count other categories', async () => {
      renderAt(paths.category('masken'), 'use')
      await screen.findByText('Maske 01')
      fireEvent.click(ionChip('RLF')!)
      await waitFor(() => expect(visibleNames()).not.toContain('LA 01'))
    })

    it('says so when nothing of the category is there', async () => {
      renderAt(paths.category('lungenautomaten'), 'use')
      await screen.findByText('LA 01')
      fireEvent.click(ionChip('LAST')!)
      expect(await screen.findByText('Nichts in diesem Standort.')).toBeInTheDocument()
    })
  })

  describe('on the item page', () => {
    it('shows the location', async () => {
      renderAt(paths.item('m03'), 'use')
      expect(await screen.findByText('Standort: RLF')).toBeInTheDocument()
    })

    it('shows the workshop for an item that is there', async () => {
      renderAt(paths.item('m01'), 'use')
      expect(await screen.findByText('Standort: AS-Werkstatt')).toBeInTheDocument()
    })
  })
})

describe('due list', () => {
  describe('Prüfen on a row', () => {
    const checkButton = (itemName: string) =>
      ionItem(itemName)?.querySelector<HTMLElement>('.item-row-check') ?? null

    it('is offered on every due row to someone who may check', async () => {
      renderAt(paths.materialDue, 'check')
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      expect(checkButton('Maske 01')).not.toBeNull()
      expect(checkButton('Maske 02')).not.toBeNull()
      expect(checkButton('LA 01')).not.toBeNull()
    })

    it('is not offered to someone who may only record uses', async () => {
      renderAt(paths.materialDue, 'use')
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      expect(checkButton('Maske 01')).toBeNull()
    })

    it('is only offered for the categories where the user may check', async () => {
      signInAs('use', { masken: 'check', lungenautomaten: 'use' })
      render(<App initialPath={paths.materialDue} />)
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      expect(checkButton('Maske 01')).not.toBeNull()
      expect(checkButton('LA 01')).toBeNull()
    })

    it('opens the check form of that item without visiting the item page', async () => {
      renderAt(paths.materialDue, 'check')
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      fireEvent.click(checkButton('Maske 02')!)
      expect(await screen.findByRole('heading', { name: 'Prüfung erfassen' })).toBeInTheDocument()
      expect(await findIon(() => ionSelect('Prüfart'))).toBeInTheDocument()
      expect(screen.getByText('Maske 02', { selector: 'p.ui-hint strong' })).toBeInTheDocument()
      expect(screen.queryByText('Status: Aktiv')).not.toBeInTheDocument()
    })

    it('goes back to the due list after saving', async () => {
      renderAt(paths.materialDue, 'check')
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      fireEvent.click(checkButton('Maske 02')!)
      await findIon(() => ionSelect('Prüfart'))
      fireEvent.click(ionButton('Speichern')!)
      expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
      expect(calls.checks).toHaveLength(1)
      expect(calls.checks[0].itemId).toBe('m02')
    })

    it('still opens the item page from the rest of the row', async () => {
      renderAt(paths.materialDue, 'check')
      await screen.findByRole('region', { name: 'Fällige Geräte' })
      fireEvent.click(ionItem('Maske 02')!)
      expect(await screen.findByText('Fälligkeiten')).toBeInTheDocument()
    })
  })

  it('places the Scannen pill beside the heading and opens recording a use', async () => {
    renderAt(paths.materialDue, 'manage')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    const scanAction = screen.getByRole('link', { name: 'Verwendung erfassen' })
    expect(scanAction).toBeInTheDocument()
    expect(ionChip('Alle')).not.toBeNull()
    fireEvent.click(scanAction)
    expect(await screen.findByLabelText('Code manuell eingeben')).toBeInTheDocument()
  })

  it('groups due items by urgency: overdue first, then due today, then due soon', async () => {
    renderAt(paths.materialDue, 'use')
    const list = await screen.findByRole('region', { name: 'Fällige Geräte' })
    const rows = [...list.querySelectorAll('.item-row')]
    expect(rows.map((r) => [r.querySelector('h2')!.textContent, r.getAttribute('data-state')])).toEqual([
      ['Maske 01', 'overdue'],
      ['Maske 05', 'overdue'],
      ['Maske 02', 'dueToday'],
      ['Maske 03', 'dueSoon'],
      ['LA 01', 'dueSoon'],
    ])
    const headers = [...list.querySelectorAll('[data-slot="list-header"]')].map((h) => h.textContent)
    expect(headers).toEqual(['Überfällig · 2', 'Heute fällig · 1', 'Bald fällig · 2'])
  })

  it('limits the list to the items of a notification', async () => {
    renderAt(paths.dueListOf(['m01', 'm02']), 'use')
    const overdue = await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(within(overdue).getByText('Maske 01')).toBeInTheDocument()
    expect(screen.getByText('Maske 02')).toBeInTheDocument()
    expect(screen.queryByText('Maske 03')).not.toBeInTheDocument()
    expect(screen.queryByText('Maske 05')).not.toBeInTheDocument()
    expect(screen.queryByText('LA 01')).not.toBeInTheDocument()
  })

  it('shows everything after Alle anzeigen', async () => {
    renderAt(paths.dueListOf(['m01']), 'use')
    await screen.findByText('Maske 01')
    expect(screen.queryByText('Maske 03')).not.toBeInTheDocument()
    fireEvent.click(await findIon(() => ionChip('Alle anzeigen')))
    expect(await screen.findByText('Maske 03')).toBeInTheDocument()
    expect(ionChip('Alle anzeigen')).not.toBeInTheDocument()
  })

  it('says when the items of a notification are done', async () => {
    pinToday('2026-10-29')
    renderAt(paths.dueListOf(['m04']), 'use')
    expect(await screen.findByText('Alles aus dieser Benachrichtigung ist erledigt.')).toBeInTheDocument()
    expect(ionChip('Alle anzeigen')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Fällige Geräte' })).not.toBeInTheDocument()
  })

  it('shows notified items that are still weeks away under Demnächst', async () => {
    pinToday('2026-10-29')
    data.items.find((i) => i.id === 'm04')!.dues[0].date = '2026-12-20'
    renderAt(paths.dueListOf(['m04', 'm01']), 'use')
    const upcoming = await screen.findByRole('region', { name: 'Demnächst' })
    expect(within(upcoming).getByText('Maske 04')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Fällige Geräte' })).getByText('Maske 01')).toBeInTheDocument()
    expect(screen.queryByText('Alles aus dieser Benachrichtigung ist erledigt.')).not.toBeInTheDocument()
  })

  it('reaches 90 days ahead and no further', async () => {
    pinToday('2026-10-29')
    data.items.find((i) => i.id === 'm04')!.dues[0].date = '2027-01-27'
    renderAt(paths.dueListOf(['m04']), 'use')
    expect(await screen.findByRole('region', { name: 'Demnächst' })).toBeInTheDocument()
  })

  it('calls an item due after more than 90 days done', async () => {
    pinToday('2026-10-29')
    data.items.find((i) => i.id === 'm04')!.dues[0].date = '2027-01-28'
    renderAt(paths.dueListOf(['m04']), 'use')
    expect(await screen.findByText('Alles aus dieser Benachrichtigung ist erledigt.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Demnächst' })).not.toBeInTheDocument()
  })

  it('does not list upcoming items without a notification filter', async () => {
    pinToday('2026-10-29')
    data.items.find((i) => i.id === 'm04')!.dues[0].date = '2026-12-20'
    renderAt(paths.materialDue, 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(screen.queryByRole('region', { name: 'Demnächst' })).not.toBeInTheDocument()
    expect(screen.queryByText('Maske 04')).not.toBeInTheDocument()
  })

  it('ignores unknown ids', async () => {
    renderAt(paths.dueListOf(['m01', 'gibt-es-nicht']), 'use')
    expect(await screen.findByText('Maske 01')).toBeInTheDocument()
    expect(screen.queryByText('Maske 02')).not.toBeInTheDocument()
    expect(screen.queryByText('Alles aus dieser Benachrichtigung ist erledigt.')).not.toBeInTheDocument()
  })
})

describe('loading', () => {
  it('shows the offline notice instead of an empty list', async () => {
    failing.reads = true
    renderAt(paths.materialDue, 'use')
    expect(await screen.findByText(offlineNotice)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Fällige Geräte' })).not.toBeInTheDocument()
  })

  it('tells a user without categories why the list is empty', async () => {
    data.categories = []
    data.items = []
    renderAt(paths.materialDue, 'use')
    expect(await screen.findByText('Noch keine Kategorie freigegeben.')).toBeInTheDocument()
  })

  it('recovers when the connection returns', async () => {
    failing.reads = true
    renderAt(paths.materialDue, 'use')
    await screen.findByText(offlineNotice)
    failing.reads = false
    window.dispatchEvent(new Event('online'))
    expect(await screen.findByText('Maske 01')).toBeInTheDocument()
  })

  it('reloads when coming back to a page', async () => {
    renderAt(paths.materialDue, 'check')
    await screen.findByText('Maske 01')
    data.items[0].name = 'Maske Neu'
    fireEvent.click(await findIon(() => ionTab('Start')))
    await screen.findByRole('heading', { name: 'Start' })
    fireEvent.click(ionTab('Material')!)
    expect(await screen.findByText('Maske Neu')).toBeInTheDocument()
  })
})

describe('item', () => {
  it('shows dues and history', async () => {
    renderAt(paths.item('m01'), 'use')
    expect(await screen.findByText('Lebensdauer')).toBeInTheDocument()
    fireEvent.click(ionSegmentButton('Verlauf')!)
    expect(await screen.findByText('Maskenprüfung: bestanden')).toBeInTheDocument()
  })

  describe('tabs', () => {
    it('shows what is needed daily on Übersicht and keeps the rest out of the way', async () => {
      renderAt(paths.item('m01'), 'manage')
      expect(await screen.findByText('Lebensdauer')).toBeInTheDocument()
      expect(ionSegmentButton('Übersicht')).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByText('Standort: AS-Werkstatt')).toBeInTheDocument()
      expect(button('Verwendung erfassen')).toBeInTheDocument()
      expect(button('Prüfung erfassen')).toBeInTheDocument()
      expect(screen.queryByText('Maskenprüfung: bestanden')).not.toBeInTheDocument()
      expect(screen.queryByText('Seriennummer: DR-4711-01')).not.toBeInTheDocument()
      expect(button('Bearbeiten')).not.toBeInTheDocument()
      expect(button('Ausscheiden')).not.toBeInTheDocument()
      expect(button('Umlagern')).toBeInTheDocument()
    })

    it('holds the facts and the rare actions under Einstellungen', async () => {
      renderAt(paths.item('m01'), 'manage')
      fireEvent.click(await findIon(() => ionSegmentButton('Einstellungen')))
      expect(await screen.findByText('Seriennummer: DR-4711-01')).toBeInTheDocument()
      expect(screen.getByText('Code: M-001')).toBeInTheDocument()
      for (const name of ['Bearbeiten', 'Ausscheiden']) expect(button(name)).toBeInTheDocument()
      expect(screen.queryByText('Lebensdauer')).not.toBeInTheDocument()
      expect(button('Verwendung erfassen')).not.toBeInTheDocument()
    })

    it('opens a tab from the address, so coming back keeps it', async () => {
      renderAt(`${paths.item('m01')}?ansicht=verlauf`, 'use')
      expect(await screen.findByText('Maskenprüfung: bestanden')).toBeInTheDocument()
      expect(ionSegmentButton('Verlauf')).toHaveAttribute('aria-selected', 'true')
      expect(screen.queryByText('Lebensdauer')).not.toBeInTheDocument()
    })
  })

  it('recovers its actions after permissions failed to load at start', async () => {
    signInAs('check')
    levelsFailing.value = true
    render(<App initialPath={paths.materialDue} />)
    await screen.findByText('Maske 01')
    fireEvent.click(await findIon(() => ionTab('Start')))
    await screen.findByRole('heading', { name: 'Start' })
    levelsFailing.value = false
    fireEvent.click(ionTab('Material')!)
    fireEvent.click(await findIon(() => ionSegmentButton('Fällig')))
    fireEvent.click(await screen.findByText('Maske 01'))
    expect(await findIon(() => ionButton('Prüfung erfassen'))).toBeInTheDocument()
  })

  it('keeps known permissions when reloading them fails', async () => {
    renderAt(paths.materialDue, 'check')
    await screen.findByText('Maske 01')
    levelsFailing.value = true
    fireEvent.click(await screen.findByText('Maske 01'))
    expect(await findIon(() => ionButton('Prüfung erfassen'))).toBeInTheDocument()
  })

  it('reports an item the user cannot see', async () => {
    renderAt(paths.item('nope'), 'use')
    expect(await screen.findByRole('heading', { name: 'Gerät nicht gefunden' })).toBeInTheDocument()
  })
})

describe('item actions follow level', () => {
  it('use', async () => {
    renderAt(paths.item('m01'), 'use')
    expect(await findIon(() => ionButton('Verwendung erfassen'))).toBeInTheDocument()
    expect(button('Prüfung erfassen')).not.toBeInTheDocument()
    expect(button('Bearbeiten')).not.toBeInTheDocument()
  })

  it('check', async () => {
    renderAt(paths.item('m01'), 'check')
    expect(await findIon(() => ionButton('Prüfung erfassen'))).toBeInTheDocument()
    fireEvent.click(ionSegmentButton('Einstellungen')!)
    expect(await findIon(() => ionButton('Ausscheiden'))).toBeInTheDocument()
    expect(button('Bearbeiten')).not.toBeInTheDocument()
  })

  it('manage', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'manage')
    expect(await findIon(() => ionButton('Bearbeiten'))).toBeInTheDocument()
    expect(button('Etikett drucken')).not.toBeInTheDocument()
  })
})

describe('the two main actions of an item', () => {
  const bar = () => document.querySelector('.ui-actions')
  const inBar = (text: string) => ([...(bar()?.querySelectorAll('[data-slot="button"]') ?? [])] as HTMLElement[]).find((b) => b.textContent?.trim() === text)

  it('sit together in the bottom bar, Prüfung above Verwendung, for someone who may check', async () => {
    renderAt(paths.item('m01'), 'check')
    await findIon(() => ionButton('Verwendung erfassen'))
    const check = inBar('Prüfung erfassen')
    const use = inBar('Verwendung erfassen')
    expect(check).toBeDefined()
    expect(use).toBeDefined()
    // Prüfung comes first in the bar, so it is drawn above the Verwendung button.
    expect(check!.compareDocumentPosition(use!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('differ in color, so they are easy to tell apart: Prüfung in the check green, Verwendung in the red of the app', async () => {
    renderAt(paths.item('m01'), 'check')
    await findIon(() => ionButton('Verwendung erfassen'))
    expect(inBar('Prüfung erfassen')).toHaveAttribute('data-variant', 'check')
    expect(inBar('Verwendung erfassen')).toHaveAttribute('data-variant', 'default')
  })

  it('have the same weight: both are solid buttons', async () => {
    renderAt(paths.item('m01'), 'check')
    await findIon(() => ionButton('Verwendung erfassen'))
    for (const text of ['Prüfung erfassen', 'Verwendung erfassen']) {
      const el = inBar(text)!
      expect(['outline', 'ghost']).not.toContain(el.getAttribute('data-variant'))
      expect(el).toHaveClass('w-full')
    }
  })

  it('leave the row of smaller actions to Bearbeiten and Ausscheiden', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'check')
    await findIon(() => ionButton('Ausscheiden'))
    const row = document.querySelector('.ui-actionrow')!
    expect(row.textContent).not.toContain('Prüfung erfassen')
    expect(row.textContent).toContain('Ausscheiden')
  })

  it('open the check form', async () => {
    renderAt(paths.item('m01'), 'check')
    await findIon(() => ionButton('Verwendung erfassen'))
    fireEvent.click(inBar('Prüfung erfassen')!)
    expect(await screen.findByRole('heading', { name: 'Prüfung erfassen' })).toBeInTheDocument()
  })

  it('open the use form for the item directly', async () => {
    renderAt(paths.item('m01'), 'check')
    await findIon(() => ionButton('Verwendung erfassen'))
    fireEvent.click(inBar('Verwendung erfassen')!)
    expect(await screen.findByLabelText('Datum')).toBeInTheDocument()
  })

  it('show only Verwendung to someone who may not check', async () => {
    renderAt(paths.item('m01'), 'use')
    await findIon(() => ionButton('Verwendung erfassen'))
    expect(inBar('Verwendung erfassen')).toBeDefined()
    expect(inBar('Prüfung erfassen')).toBeUndefined()
  })

  it('are gone for an item that was retired', async () => {
    renderAt(paths.item('m06'), 'manage')
    await screen.findByText('Fälligkeiten')
    expect(bar()).toBeNull()
    expect(button('Prüfung erfassen')).toBeNull()
  })
})

describe('record use', () => {
  it('scan loop ignores duplicates and ends in the form', async () => {
    renderAt(paths.recordUse, 'use')
    await scan('M-001')
    await scan('M-001')
    await scan('M-002')
    const list = await screen.findByRole('list', { name: 'Gescannte Geräte' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2))
    fireEvent.click(ionButton('Fertig')!)
    expect(await screen.findByLabelText('Erfasst von')).toBeInTheDocument()
  })

  it('unknown code offers assignment only to manage', async () => {
    renderAt(paths.recordUse, 'use')
    await scan('UNKNOWN-1')
    expect(await screen.findByText('Nicht gefunden: UNKNOWN-1')).toBeInTheDocument()
    expect(button('Gerät zuordnen')).not.toBeInTheDocument()
  })

  it('unknown code can be assigned at manage level', async () => {
    renderAt(paths.recordUse, 'manage')
    await scan('UNKNOWN-1')
    fireEvent.click(await findIon(() => ionButton('Gerät zuordnen')))
    fireEvent.click(await findIon(() => ionItem('LA 02')))
    const list = await screen.findByRole('list', { name: 'Gescannte Geräte' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
    expect(within(list).getByText('LA 02')).toBeInTheDocument()
    expect(calls.assigned).toEqual([{ itemId: 'l02', barcode: 'UNKNOWN-1' }])
    expect(screen.queryByText('Nicht gefunden: UNKNOWN-1')).not.toBeInTheDocument()
  })

  it('a code that another item has is refused and nothing is added', async () => {
    failing.barcode = true
    renderAt(paths.recordUse, 'manage')
    await scan('UNKNOWN-1')
    fireEvent.click(await findIon(() => ionButton('Gerät zuordnen')))
    fireEvent.click(await findIon(() => ionItem('LA 02')))
    expect(await screen.findByText('Code ist bereits vergeben.')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Gescannte Geräte' })).queryAllByRole('listitem')).toHaveLength(0)
  })

  describe('with the camera', () => {
    const listed = async (count: number) => {
      const list = await screen.findByRole('list', { name: 'Gescannte Geräte' })
      await waitFor(() => expect(within(list).queryAllByRole('listitem')).toHaveLength(count))
    }

    it('adds a scanned item once', async () => {
      renderAt(paths.recordUse, 'use')
      await screen.findByTestId('scanner')
      scanCode('M-001')
      scanCode('M-001')
      scanCode('M-002')
      await listed(2)
    })

    it('treats the code of a retired item as unknown', async () => {
      renderAt(paths.recordUse, 'use')
      await screen.findByTestId('scanner')
      scanCode('M-006')
      expect(await screen.findByText('Nicht gefunden: M-006')).toBeInTheDocument()
      await listed(0)
    })

    it('offers assignment only to manage', async () => {
      renderAt(paths.recordUse, 'use')
      await screen.findByTestId('scanner')
      scanCode('UNKNOWN-1')
      expect(await screen.findByText('Nicht gefunden: UNKNOWN-1')).toBeInTheDocument()
      expect(button('Gerät zuordnen')).not.toBeInTheDocument()
    })

    it('stops the camera in the form step', async () => {
      renderAt(paths.recordUse, 'use')
      await screen.findByTestId('scanner')
      scanCode('M-001')
      await listed(1)
      fireEvent.click(ionButton('Fertig')!)
      await screen.findByLabelText('Erfasst von')
      expect(scannerActive()).toBe(false)
    })
  })
})

describe('saving a use', () => {
  async function scanAndOpenForm(...codes: string[]) {
    for (const code of codes) await scan(code)
    const list = await screen.findByRole('list', { name: 'Gescannte Geräte' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(codes.length))
    fireEvent.click(ionButton('Fertig')!)
    await screen.findByLabelText('Erfasst von')
  }

  it('saves one use per item with the form values', async () => {
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001', 'M-002')
    choose(ionSelect('Art')!, 'exercise')
    typeInto(screen.getByLabelText('Erfasst von'), 'Anna')
    typeInto(screen.getByLabelText('Notiz'), 'Atemschutzübung')
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByRole('heading', { name: 'Bestand' })
    const input = { date: today(), kind: 'exercise', recordedByName: 'Anna', note: 'Atemschutzübung' }
    expect(calls.uses).toEqual([
      { itemId: 'm01', input },
      { itemId: 'm02', input },
    ])
  })

  it('writes once on a double tap', async () => {
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001', 'M-002')
    fireEvent.click(ionButton('Speichern')!)
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByRole('heading', { name: 'Bestand' })
    expect(calls.uses.map((u) => u.itemId)).toEqual(['m01', 'm02'])
  })

  it('refuses a future date', async () => {
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001')
    typeInto(screen.getByLabelText('Datum'), '2062-01-01')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Datum darf nicht in der Zukunft liegen.')).toBeInTheDocument()
    expect(calls.uses).toEqual([])
  })

  it('prefills Erfasst von with the name of the logged in user', async () => {
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001')
    expect(screen.getByLabelText('Erfasst von')).toHaveValue('Test Benutzer')
  })

  it('saves the prefilled name with the use', async () => {
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.uses).toHaveLength(1))
    expect(calls.uses[0].input.recordedByName).toBe('Test Benutzer')
  })

  it('remembers who recorded for this account on this device', async () => {
    localStorage.setItem('intern.recordedBy:u1', 'Anna')
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001')
    expect(screen.getByLabelText('Erfasst von')).toHaveValue('Anna')
    typeInto(screen.getByLabelText('Erfasst von'), 'Berta')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(localStorage.getItem('intern.recordedBy:u1')).toBe('Berta'))
  })

  it('does not show the name remembered for another account', async () => {
    localStorage.setItem('intern.recordedBy:u2', 'Anna')
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001')
    expect(screen.getByLabelText('Erfasst von')).toHaveValue('Test Benutzer')
  })

  it('keeps only the unsaved items after a failure, so a retry writes each once', async () => {
    failing.useFor.add('m02')
    renderAt(paths.recordUse, 'use')
    await scanAndOpenForm('M-001', 'M-002', 'M-003')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Speichern fehlgeschlagen.')).toBeInTheDocument()
    expect(screen.getByText('Maske 02, Maske 03')).toBeInTheDocument()

    failing.useFor.clear()
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByRole('heading', { name: 'Bestand' })
    expect(calls.uses.map((u) => u.itemId)).toEqual(['m01', 'm02', 'm03'])
  })

  it('does not find a retired item by its code', async () => {
    renderAt(paths.recordUse, 'use')
    await scan('M-006')
    expect(await screen.findByText('Nicht gefunden: M-006')).toBeInTheDocument()
  })
})

describe('recording a check with measurements', () => {
  async function open() {
    data.checkTypes[0].procedure = 'mask'
    renderAt(paths.recordCheck('m01'), 'check')
    await findIon(() => ionSelect('Prüfart'))
  }
  const field = (label: string) => screen.getByLabelText(label)
  const enter = (end: string, opening: string) => {
    typeInto(field('Druck nach 15 s (mbar)'), end)
    typeInto(field('Öffnungsdruck (mbar)'), opening)
  }
  const result = () => ionSelect('Ergebnis')!.getAttribute('value') ?? (ionSelect('Ergebnis') as HTMLInputElement).value

  it('explains the mask test step by step, without anything to tick', async () => {
    await open()
    expect(screen.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      'Dichtstopfen an die Maske anschließen',
      'Gerät auf „Maske“ umstellen',
      'Sauggebläse aufdrehen',
      'Unterdruck auf etwas über -10 mbar erhöhen',
      'Mit dem Ablasshahn auf -10 mbar annähern',
      '15 Sekunden warten: Der Unterdruck darf höchstens auf -8 mbar absinken',
      'Unterdruck auf 0 absenken',
      'Hebel „10 l/min“ auf „Ein“ stellen',
      'Druck ablesen: Er muss zwischen 4,2 und 8 mbar liegen',
      'Hebel „10 l/min“ auf „Aus“ stellen',
    ])
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('puts the controls between the steps they belong to', async () => {
    await open()
    const order = [
      screen.getByText(/^15 Sekunden warten: /),
      screen.getByRole('timer'),
      field('Druck nach 15 s (mbar)'),
      screen.getByText('Unterdruck auf 0 absenken'),
      screen.getByText(/^Druck ablesen/),
      field('Öffnungsdruck (mbar)'),
      screen.getByText('Hebel „10 l/min“ auf „Aus“ stellen'),
    ]
    for (const [i, element] of order.slice(1).entries()) {
      expect(order[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('has no field for the start pressure, which is always -10 mbar', async () => {
    await open()
    expect(screen.queryByLabelText(/Startdruck/)).toBeNull()
  })

  it('shows both tests with their values prefilled', async () => {
    await open()
    expect(screen.getByText('Dichtprüfung')).toBeInTheDocument()
    expect(screen.getByText('Öffnungsdruck des Ausatemventils')).toBeInTheDocument()
    expect(field('Druck nach 15 s (mbar)')).toHaveValue('-10')
    expect(field('Öffnungsdruck (mbar)')).toHaveValue('5')
  })

  const step = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

  it('changes each value in steps of 0,5 and 0,1', async () => {
    await open()
    step('Druck nach 15 s +0,5')
    step('Druck nach 15 s +0,1')
    expect(field('Druck nach 15 s (mbar)')).toHaveValue('-9,4')
    step('Öffnungsdruck +0,1')
    step('Öffnungsdruck +0,1')
    step('Öffnungsdruck +0,1')
    expect(field('Öffnungsdruck (mbar)')).toHaveValue('5,3')
  })

  it('cannot step from something that is not a number', async () => {
    await open()
    typeInto(field('Öffnungsdruck (mbar)'), 'x')
    expect(screen.getByRole('button', { name: 'Öffnungsdruck +0,1' })).toBeDisabled()
  })

  it('starts the opening pressure at the latest check that has one', async () => {
    const reading = (id: string, date: string, opening?: number) => ({
      id, itemId: 'm01', date, kind: 'check' as const, title: 'Maskenprüfung', detail: '',
      check: { result: 'passed' as const, note: '', readings: opening ? { start: -10, end: -9, opening } : undefined },
    })
    data.history = [reading('c3', '2026-10-02'), reading('c2', '2026-05-02', 4.6), reading('c1', '2025-05-02', 5.8)]
    await open()
    expect(field('Öffnungsdruck (mbar)')).toHaveValue('4,6')
  })

  it('asks before it saves values nobody changed', async () => {
    await open()
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Werte unverändert übernehmen?')).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Abbrechen')))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(calls.checks).toEqual([])

    fireEvent.click(ionButton('Speichern')!)
    fireEvent.click(await findIon(() => alertButton('Übernehmen')))
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(calls.checks[0].input).toMatchObject({ result: 'passed', leakStartMbar: -10, leakEndMbar: -10, openingPressureMbar: 5 })
  })

  it('does not ask once a value was changed', async () => {
    await open()
    step('Druck nach 15 s +0,1')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(screen.queryByText('Werte unverändert übernehmen?')).toBeNull()
  })

  it('sets the verdicts as rows, so they follow the list padding like the header and fields', async () => {
    await open()
    enter('-9,5', '5,1')
    expect(screen.getByText('Nach 15 s noch -9,5 mbar ✓').closest('[data-slot="row"]')).not.toBeNull()
    expect(screen.getByText('Öffnungsdruck 5,1 mbar ✓').closest('[data-slot="row"]')).not.toBeNull()
  })

  it('stays as it was for a check type without measurements', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    await findIon(() => ionSelect('Prüfart'))
    expect(screen.queryByText('Dichtprüfung')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Öffnungsdruck (mbar)')).not.toBeInTheDocument()
  })

  it('shows both verdicts and suggests Bestanden when both readings are within the limits', async () => {
    await open()
    enter('-9,5', '5,1')
    expect(screen.getByText('Nach 15 s noch -9,5 mbar ✓')).toBeInTheDocument()
    expect(screen.getByText('Öffnungsdruck 5,1 mbar ✓')).toBeInTheDocument()
    expect(result()).toBe('passed')
  })

  it('names the leak limit that was missed and suggests Mangel', async () => {
    await open()
    enter('-5', '5')
    expect(screen.getByText('Nach 15 s nur noch -5 mbar: undicht (höchstens auf -8 mbar)')).toBeInTheDocument()
    expect(result()).toBe('defect')
  })

  it('refuses a pressure that is further from 0 than the start, instead of calling it a loss', async () => {
    await open()
    enter('-11', '5')
    expect(screen.queryByText(/^Nach 15 s (nur )?noch/)).toBeNull()
    const end = screen.getByLabelText('Druck nach 15 s (mbar)')
    await waitFor(() => expect(end).toHaveAccessibleDescription('Der Druck muss zwischen -10 und 0 mbar liegen.'))
    expect(end).toHaveAttribute('aria-invalid', 'true')
  })

  it('does not save such a reading', async () => {
    await open()
    enter('-11', '5')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte die Messwerte prüfen.')).toBeInTheDocument()
    expect(calls.checks).toEqual([])
  })

  it('refuses a reading on the other side of 0', async () => {
    await open()
    enter('2', '5')
    const end = screen.getByLabelText('Druck nach 15 s (mbar)')
    await waitFor(() => expect(end).toHaveAttribute('aria-invalid', 'true'))
  })

  it('takes the error away when the reading is corrected', async () => {
    await open()
    enter('-11', '5')
    const end = screen.getByLabelText('Druck nach 15 s (mbar)')
    await waitFor(() => expect(end).toHaveAttribute('aria-invalid', 'true'))
    typeInto(screen.getByLabelText('Druck nach 15 s (mbar)'), '-9')
    await waitFor(() => expect(end).not.toHaveAttribute('aria-invalid'))
    expect(screen.getByText('Nach 15 s noch -9 mbar ✓')).toBeInTheDocument()
  })

  it('names the opening pressure limit that was missed and suggests Mangel', async () => {
    await open()
    enter('-9', '8,1')
    expect(screen.getByText('Öffnungsdruck 8,1 mbar: zu hoch (höchstens 8 mbar)')).toBeInTheDocument()
    expect(result()).toBe('defect')
    typeInto(field('Öffnungsdruck (mbar)'), '3,9')
    expect(screen.getByText('Öffnungsdruck 3,9 mbar: zu niedrig (mindestens 4,2 mbar)')).toBeInTheDocument()
  })

  it('follows the readings until the user picks a result, then keeps the choice', async () => {
    await open()
    enter('-5', '5')
    expect(result()).toBe('defect')
    typeInto(field('Druck nach 15 s (mbar)'), '-9,5')
    expect(result()).toBe('passed')
    choose(ionSelect('Ergebnis')!, 'defect')
    typeInto(field('Druck nach 15 s (mbar)'), '-9,8')
    expect(result()).toBe('defect')
  })

  it('saves the readings as numbers, accepting a comma or a dot', async () => {
    await open()
    enter('-9,5', '5.1')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(calls.checks[0].input).toMatchObject({
      checkTypeId: 'maskenpruefung',
      result: 'passed',
      leakStartMbar: -10,
      leakEndMbar: -9.5,
      openingPressureMbar: 5.1,
    })
  })

  it('saves a Mangel the user keeps although the readings pass', async () => {
    await open()
    enter('-9,5', '5,1')
    choose(ionSelect('Ergebnis')!, 'defect')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(calls.checks[0].input.result).toBe('defect')
  })

  it('shows the readings in the history after saving', async () => {
    await open()
    enter('-9', '5,1')
    fireEvent.click(ionButton('Speichern')!)
    // Straight to the material list, ready for the next item.
    expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
    cleanup()
    renderAt(`${paths.item('m01')}?ansicht=verlauf`, 'check')
    expect(await screen.findByText(/Dichtheit -10 → -9 mbar \(Verlust 1\), Öffnungsdruck 5,1 mbar/)).toBeInTheDocument()
  })

  it.each([
    ['both readings are missing', '', ''],
    ['the pressure after 15 s is missing', '', '5'],
    ['the opening pressure is missing', '-9', ''],
    ['a reading is not a number', 'neun', '5'],
  ])('does not save when %s', async (_name, end, opening) => {
    await open()
    enter(end, opening)
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte alle Messwerte eintragen.')).toBeInTheDocument()
    expect(calls.checks).toEqual([])
  })

  describe('the countdown', () => {
    // Only the Dichtprüfung has one.
    const countdown = () => within(screen.getByRole('timer').parentElement!)
    const press = (text: string) => fireEvent.click(countdown().getByRole('button', { name: text }))
    const buttons = () => countdown().getAllByRole('button').map((button) => button.getAttribute('aria-label'))

    it('shows the seconds and one button before it starts', async () => {
      await open()
      expect(countdown().getByRole('timer')).toHaveTextContent('15 s')
      expect(buttons()).toEqual(['15 s starten'])
    })

    it('has icons for buttons, named for screen readers', async () => {
      await open()
      const iconsOnly = () => countdown().getAllByRole('button').every((button) => button.textContent === '' && button.querySelector('svg'))
      expect(iconsOnly()).toBe(true)
      press('15 s starten')
      expect(iconsOnly()).toBe(true)
    })

    it('can be paused or ended while it is on', async () => {
      await open()
      press('15 s starten')
      expect(buttons()).toEqual(['Anhalten', 'Beenden'])
    })

    it('can be paused and goes on', async () => {
      await open()
      press('15 s starten')
      press('Anhalten')
      expect(buttons()).toEqual(['Fortsetzen', 'Beenden'])
      press('Fortsetzen')
      expect(buttons()).toEqual(['Anhalten', 'Beenden'])
    })

    it('ends with Beenden and is ready to start again', async () => {
      await open()
      press('15 s starten')
      press('Beenden')
      expect(countdown().getByRole('timer')).toHaveTextContent('15 s')
      expect(buttons()).toEqual(['15 s starten'])
    })
  })

  it('offers the other check types of the item without measurements', async () => {
    await open()
    choose(ionSelect('Prüfart')!, 'fuenfjahr')
    await waitFor(() => expect(screen.queryByText('Dichtprüfung')).not.toBeInTheDocument())
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(calls.checks[0].input.leakStartMbar).toBeUndefined()
  })
})

describe('recording a check', () => {
  it('offers only the check types of the item', async () => {
    renderAt(paths.recordCheck('l01'), 'check')
    const select = await findIon(() => ionSelect('Prüfart'))
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Jahresprüfung'])
  })

  it('preselects the default check type of the category', async () => {
    data.checkTypes = data.checkTypes.map((t) => ({ ...t, isDefault: t.id === 'fuenfjahr' }))
    renderAt(paths.recordCheck('m01'), 'check')
    expect(await findIon(() => ionSelect('Prüfart'))).toHaveValue('fuenfjahr')
  })

  it('ignores the default of another category', async () => {
    data.checkTypes = data.checkTypes.map((t) => ({ ...t, isDefault: t.id === 'la-jahr' }))
    renderAt(paths.recordCheck('m01'), 'check')
    expect(await findIon(() => ionSelect('Prüfart'))).toHaveValue('maskenpruefung')
  })

  it('falls back to the first check type without a default', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    expect(await findIon(() => ionSelect('Prüfart'))).toHaveValue('maskenpruefung')
  })

  it('still lets the user pick another type than the default', async () => {
    data.checkTypes = data.checkTypes.map((t) => ({ ...t, isDefault: t.id === 'fuenfjahr' }))
    renderAt(paths.recordCheck('m01'), 'check')
    choose(await findIon(() => ionSelect('Prüfart')), 'maskenpruefung')
    expect(ionSelect('Prüfart')!).toHaveValue('maskenpruefung')
  })

  it('saves, goes to the material list and keeps the entry in the history of the item', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    choose(await findIon(() => ionSelect('Prüfart')), 'fuenfjahr')
    typeInto(screen.getByLabelText('Datum'), '2026-10-20')
    choose(ionSelect('Ergebnis')!, 'defect')
    typeInto(screen.getByLabelText('Notiz'), 'Riss')
    fireEvent.click(ionButton('Speichern')!)
    // Straight to the material list, ready for the next item.
    expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
    cleanup()
    renderAt(`${paths.item('m01')}?ansicht=verlauf`, 'check')
    expect(await screen.findByText('5-Jahres-Prüfung: Mangel')).toBeInTheDocument()
    expect(calls.checks).toEqual([
      { itemId: 'm01', input: { checkTypeId: 'fuenfjahr', date: '2026-10-20', result: 'defect', note: 'Riss' } },
    ])
  })

  it('writes once on a double tap', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    await findIon(() => ionSelect('Prüfart'))
    fireEvent.click(ionButton('Speichern')!)
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks.length).toBeGreaterThan(0))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls.checks).toHaveLength(1)
  })

  it('refuses a future date', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    typeInto(await screen.findByLabelText('Datum'), '2062-01-01')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Datum darf nicht in der Zukunft liegen.')).toBeInTheDocument()
    expect(calls.checks).toEqual([])
  })

  it('defaults to today and a pass', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    expect(await screen.findByLabelText('Datum')).toHaveValue(today())
    expect(ionSelect('Ergebnis')!).toHaveValue('passed')
    await waitFor(() => expect(selectedText(ionSelect('Ergebnis')!)).toBe('Bestanden'))
  })

  it('reports a failed save', async () => {
    renderAt(paths.recordCheck('m01'), 'check')
    await findIon(() => ionSelect('Prüfart'))
    failing.check = true
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Speichern fehlgeschlagen.')).toBeInTheDocument()
  })
})

describe('retiring', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('retires after confirmation', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'check')
    fireEvent.click(await findIon(() => ionButton('Ausscheiden')))
    expect(await screen.findByText('Maske 01 ausscheiden?')).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Ausscheiden')))
    await waitFor(() => expect(calls.retired).toEqual(['m01']))
  })

  it('does nothing when dismissed', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'check')
    fireEvent.click(await findIon(() => ionButton('Ausscheiden')))
    fireEvent.click(await findIon(() => alertButton('Abbrechen')))
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeInTheDocument())
    expect(calls.retired).toEqual([])
  })

  it('offers nothing on an item already retired', async () => {
    renderAt(`${paths.item('m06')}?ansicht=einstellungen`, 'manage')
    await findIon(() => ionButton('Bearbeiten'))
    expect(button('Ausscheiden')).not.toBeInTheDocument()
    expect(button('Prüfung erfassen')).not.toBeInTheDocument()
    expect(button('Verwendung erfassen')).not.toBeInTheDocument()
  })
})

describe('required fields', () => {
  const message = 'Bitte ausfüllen.'
  const set = (label: string, value: string) => typeInto(screen.getByLabelText(label), value)
  const field = (label: string) => screen.getByLabelText(label)

  describe('item form', () => {
    it('marks Bezeichnung as required and the optional fields as not', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      expect(field('Bezeichnung')).toBeRequired()
      expect(field('Seriennummer')).not.toBeRequired()
    })

    it('shows no error before Speichern is pressed, and the button can be pressed', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      expect(screen.queryByText(message)).toBeNull()
      expect(ionButton('Gerät anlegen')).toHaveProperty('disabled', false)
    })

    it('marks the empty Bezeichnung with a message and saves nothing', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(field('Bezeichnung')).toHaveAttribute('aria-invalid', 'true'))
      expect(field('Bezeichnung')).toHaveAccessibleDescription(message)
      expect(calls.createdItems).toEqual([])
    })

    it('treats a name of only spaces as empty', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      set('Bezeichnung', '   ')
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(field('Bezeichnung')).toHaveAttribute('aria-invalid', 'true'))
      expect(calls.createdItems).toEqual([])
    })

    it('takes the error away once a name is typed, and then saves', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(field('Bezeichnung')).toHaveAttribute('aria-invalid', 'true'))
      set('Bezeichnung', 'Maske 07')
      choose(ionSelect('Ausführung')!, '5-Punkt')
      await waitFor(() => expect(field('Bezeichnung')).not.toHaveAttribute('aria-invalid'))
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(calls.createdItems).toHaveLength(1))
    })

    it('does the same when editing an item', async () => {
      renderAt(paths.itemEdit('m01'), 'manage')
      await screen.findByLabelText('Bezeichnung')
      set('Bezeichnung', '')
      fireEvent.click(await findIon(() => ionButton('Speichern')))
      await waitFor(() => expect(field('Bezeichnung')).toHaveAttribute('aria-invalid', 'true'))
      expect(calls.updatedItems).toEqual([])
    })
  })

  describe('check type form', () => {
    const open = async () => {
      renderAt(paths.checkTypeNew('masken'), 'manage')
      await findIon(() => ionButton('Prüfart anlegen'))
    }

    it('marks Name as required', async () => {
      await open()
      expect(field('Name')).toBeRequired()
      expect(field('Intervall in Monaten')).not.toBeRequired()
    })

    it('marks an empty Name and saves nothing', async () => {
      await open()
      fireEvent.click(ionButton('Prüfart anlegen')!)
      await waitFor(() => expect(field('Name')).toHaveAttribute('aria-invalid', 'true'))
      expect(field('Name')).toHaveAccessibleDescription(message)
      expect(calls.createdCheckTypes).toEqual([])
    })

    it('still asks for an interval or "nach Verwendung" once there is a name', async () => {
      await open()
      set('Name', 'Sichtprüfung')
      fireEvent.click(ionButton('Prüfart anlegen')!)
      expect(await screen.findByText('Intervall oder „nach Verwendung“ angeben.')).toBeInTheDocument()
      expect(calls.createdCheckTypes).toEqual([])
    })
  })

  describe('Standort form', () => {
    it('marks Name as required and an empty one with a message', async () => {
      renderAt(paths.adminLocations, 'manage')
      await findIon(() => ionButton('Standort anlegen'))
      expect(field('Name')).toBeRequired()
      fireEvent.click(ionButton('Standort anlegen')!)
      await waitFor(() => expect(field('Name')).toHaveAttribute('aria-invalid', 'true'))
      expect(calls.createdLocations).toEqual([])
    })
  })

  describe('readings of a check', () => {
    const open = async () => {
      data.checkTypes = data.checkTypes.map((t, i) => (i === 0 ? { ...t, procedure: 'mask' as const } : t))
      renderAt(paths.recordCheck('m01'), 'check')
      await findIon(() => ionSelect('Prüfart'))
    }
    const readings = ['Druck nach 15 s (mbar)', 'Öffnungsdruck (mbar)']

    it('marks both readings as required', async () => {
      await open()
      for (const label of readings) expect(field(label)).toBeRequired()
    })

    it('marks every empty reading when Speichern is pressed and saves nothing', async () => {
      await open()
      for (const label of readings) set(label, '')
      fireEvent.click(ionButton('Speichern')!)
      expect(await screen.findByText('Bitte alle Messwerte eintragen.')).toBeInTheDocument()
      for (const label of readings) {
        await waitFor(() => expect(field(label)).toHaveAttribute('aria-invalid', 'true'))
        expect(field(label)).toHaveAccessibleDescription(message)
      }
      expect(calls.checks).toEqual([])
    })

    it('says that a reading is not a number', async () => {
      await open()
      set('Druck nach 15 s (mbar)', 'neun')
      set('Öffnungsdruck (mbar)', '5')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(field('Druck nach 15 s (mbar)')).toHaveAccessibleDescription('Bitte eine Zahl eintragen.'))
    })

    it('shows no errors before Speichern, and takes each away as it is filled in', async () => {
      await open()
      for (const label of readings) expect(field(label)).not.toHaveAttribute('aria-invalid')
      for (const label of readings) set(label, '')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(field('Öffnungsdruck (mbar)')).toHaveAttribute('aria-invalid', 'true'))
      set('Öffnungsdruck (mbar)', '5,1')
      await waitFor(() => expect(field('Öffnungsdruck (mbar)')).not.toHaveAttribute('aria-invalid'))
      expect(field('Druck nach 15 s (mbar)')).toHaveAttribute('aria-invalid', 'true')
    })

    it('has no star on a check type without readings', async () => {
      renderAt(paths.recordCheck('m01'), 'check')
      await findIon(() => ionSelect('Prüfart'))
      expect(document.querySelector('ion-input.ui-required')).toBeNull()
    })
  })
})

describe('locations in the forms', () => {
  const set = (label: string, value: string) => typeInto(screen.getByLabelText(label), value)
  const optionTexts = (label: string) => [...ionSelect(label)!.querySelectorAll('option:not([hidden])')].map((o) => o.textContent)

  describe('item form', () => {
    it('offers the locations, the workshop preselected for a new item', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await findIon(() => ionSelect('Standort'))
      expect(optionTexts('Standort')).toEqual(['AS-Werkstatt', 'LAST', 'RLF'])
      expect(ionSelect('Standort')).toHaveValue('werkstatt')
    })

    it('saves a new item in the chosen location', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await findIon(() => ionSelect('Standort'))
      set('Bezeichnung', 'Maske 07')
      choose(ionSelect('Ausführung')!, '5-Punkt')
      choose(ionSelect('Standort')!, 'rlf')
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(calls.createdItems).toHaveLength(1))
      expect(calls.createdItems[0].input.locationId).toBe('rlf')
    })

    it('puts a new item in the workshop unless told otherwise', async () => {
      renderAt(paths.itemNew('masken'), 'manage')
      await findIon(() => ionSelect('Standort'))
      set('Bezeichnung', 'Maske 07')
      choose(ionSelect('Ausführung')!, '5-Punkt')
      fireEvent.click(ionButton('Gerät anlegen')!)
      await waitFor(() => expect(calls.createdItems).toHaveLength(1))
      expect(calls.createdItems[0].input.locationId).toBe('werkstatt')
    })

    it('shows where an existing item is and moves it by hand', async () => {
      renderAt(paths.itemEdit('m03'), 'manage')
      await findIon(() => ionSelect('Standort'))
      expect(ionSelect('Standort')).toHaveValue('rlf')
      choose(ionSelect('Standort')!, 'last')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(calls.updatedItems).toHaveLength(1))
      expect(calls.updatedItems[0].input.locationId).toBe('last')
    })
  })

  describe('recording a check', () => {
    const open = async (itemId = 'm01') => {
      renderAt(paths.recordCheck(itemId), 'check')
      await findIon(() => ionSelect('Prüfart'))
    }

    it('offers a Standort for a passed check, the workshop preselected', async () => {
      await open('m03')
      expect(optionTexts('Standort')).toEqual(['AS-Werkstatt', 'LAST', 'RLF'])
      // The item is in RLF, but after a check it is the workshop unless a truck is picked.
      expect(ionSelect('Standort')).toHaveValue('werkstatt')
    })

    it('moves the item to the chosen truck and shows it afterwards', async () => {
      await open()
      choose(ionSelect('Standort')!, 'rlf')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(calls.checks).toHaveLength(1))
      expect(calls.checks[0].input.locationId).toBe('rlf')
      await screen.findByRole('heading', { name: 'Fällig' })
      cleanup()
      renderAt(paths.item('m01'), 'check')
      // On the item page, as a fact and in the new history entry.
      expect(await screen.findByText('Standort: RLF')).toBeInTheDocument()
      fireEvent.click(ionSegmentButton('Verlauf')!)
      expect(await screen.findByText('Standort: RLF')).toBeInTheDocument()
    })

    it('saves the workshop when nothing else is picked', async () => {
      await open('m03')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(calls.checks).toHaveLength(1))
      expect(calls.checks[0].input.locationId).toBe('werkstatt')
    })

    it.each([['defect'], ['retired']])('has no Standort for the result %s', async (result) => {
      await open()
      choose(ionSelect('Ergebnis')!, result)
      await waitFor(() => expect(ionSelect('Standort')).toBeNull())
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(calls.checks).toHaveLength(1))
      expect(calls.checks[0].input.locationId).toBeUndefined()
    })

    it('comes back when the result is passed again', async () => {
      await open()
      choose(ionSelect('Ergebnis')!, 'defect')
      await waitFor(() => expect(ionSelect('Standort')).toBeNull())
      choose(ionSelect('Ergebnis')!, 'passed')
      expect(await findIon(() => ionSelect('Standort'))).toHaveValue('werkstatt')
    })

    it('follows the suggested result of the readings', async () => {
      data.checkTypes = data.checkTypes.map((t, i) => (i === 0 ? { ...t, procedure: 'mask' as const } : t))
      await open()
      typeInto(screen.getByLabelText('Druck nach 15 s (mbar)'), '-5')
      typeInto(screen.getByLabelText('Öffnungsdruck (mbar)'), '5')
      await waitFor(() => expect(ionSelect('Standort')).toBeNull())
      typeInto(screen.getByLabelText('Druck nach 15 s (mbar)'), '-9,5')
      expect(await findIon(() => ionSelect('Standort'))).toBeInTheDocument()
    })
  })

  describe('Standorte in Verwaltung', () => {
    const openTab = async () => {
      renderAt(paths.adminLocations, 'manage')
      await findIon(() => ionButton('Standort anlegen'))
    }

    it('lists the locations and marks the default', async () => {
      await openTab()
      expect(ionItem('AS-Werkstatt')).toHaveTextContent('Standard')
      expect(ionItem('RLF')).not.toBeNull()
      expect(ionItem('LAST')).not.toBeNull()
    })

    it('adds a location', async () => {
      await openTab()
      set('Name', 'LF 16')
      fireEvent.click(ionButton('Standort anlegen')!)
      await waitFor(() => expect(calls.createdLocations).toEqual(['LF 16']))
    })

    it('says so when the name is taken', async () => {
      failing.locationName = true
      await openTab()
      set('Name', 'RLF')
      fireEvent.click(ionButton('Standort anlegen')!)
      expect(await screen.findByText('Name ist bereits vergeben.')).toBeInTheDocument()
    })

    it('renames a location', async () => {
      await openTab()
      fireEvent.click(screen.getByRole('button', { name: 'RLF' }))
      const name = await screen.findByLabelText('Name')
      expect(name).toHaveValue('RLF')
      typeInto(name, 'RLF 1')
      fireEvent.click(ionButton('Speichern')!)
      await waitFor(() => expect(calls.updatedLocations).toEqual([{ id: 'rlf', name: 'RLF 1' }]))
    })

    it('deletes a location after confirming', async () => {
      await openTab()
      fireEvent.click(screen.getByRole('button', { name: 'LAST' }))
      fireEvent.click(await findIon(() => ionButton('Standort löschen')))
      fireEvent.click(await findIon(() => alertButton('Löschen')))
      await waitFor(() => expect(calls.deletedLocations).toEqual(['last']))
    })

    const names = () => [...document.querySelectorAll('[data-slot="row"]')].map((r) => r.querySelector('[data-slot="row-label"]')?.textContent).filter(Boolean)

    it('moves a location up and down, and Bestand and Start follow', async () => {
      await openTab()
      expect(names()).toEqual(['LAST', 'RLF', 'AS-WerkstattStandard'])
      expect(screen.getByRole('button', { name: 'LAST nach oben' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'AS-Werkstatt nach unten' })).toBeDisabled()
      fireEvent.click(screen.getByRole('button', { name: 'RLF nach oben' }))
      expect(names()).toEqual(['RLF', 'LAST', 'AS-WerkstattStandard'])
      await waitFor(() => expect(calls.locationOrders).toEqual([['rlf', 'last', 'werkstatt']]))
      cleanup()
      data.stockGoals = ['last', 'rlf'].map((locationId) => ({ id: `g-${locationId}`, categoryId: 'masken', locationId, variant: '5-Punkt', target: 1 }))
      for (const path of [paths.materialStock, paths.start]) {
        renderAt(path, 'manage')
        const rlf = await screen.findByRole('region', { name: 'RLF' })
        const last = screen.getByRole('region', { name: 'LAST' })
        expect(rlf.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING, path).toBeTruthy()
        cleanup()
      }
    })

    it('goes back to the saved order when saving fails', async () => {
      failing.locationOrder = true
      await openTab()
      fireEvent.click(screen.getByRole('button', { name: 'LAST nach unten' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Speichern fehlgeschlagen')
      expect(names()).toEqual(['LAST', 'RLF', 'AS-WerkstattStandard'])
    })

    it('explains that a location in use cannot be deleted', async () => {
      failing.locationInUse = true
      await openTab()
      fireEvent.click(screen.getByRole('button', { name: 'RLF' }))
      fireEvent.click(await findIon(() => ionButton('Standort löschen')))
      fireEvent.click(await findIon(() => alertButton('Löschen')))
      expect(await screen.findByText('Standort wird noch verwendet und kann nicht gelöscht werden.')).toBeInTheDocument()
    })

    it('does not offer to delete the default location', async () => {
      await openTab()
      fireEvent.click(screen.getByRole('button', { name: 'AS-Werkstatt Standard' }))
      await screen.findByLabelText('Name')
      expect(ionButton('Standort löschen')).toBeNull()
    })
  })
})

describe('manage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const lastChecked = (type: string) => screen.findByLabelText(`Zuletzt geprüft am (${type})`)
  const set = (label: string, value: string) => typeInto(screen.getByLabelText(label), value)
  // The check types of a category as a list; clicking one opens its edit page.
  const openCheckTypes = async () => {
    renderAt(paths.adminCheckTypes('masken'), 'manage')
    await findIon(() => ionItem('Maskenprüfung'))
  }
  const openNewCheckType = async () => {
    renderAt(paths.checkTypeNew('masken'), 'manage')
    await findIon(() => ionButton('Prüfart anlegen'))
  }

  it('lists only categories at manage level', async () => {
    signInAs('use', { masken: 'manage', lungenautomaten: 'use' })
    render(<App initialPath={paths.adminItems()} />)
    const select = await findIon(() => ionSelect('Kategorie'))
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Atemschutzmasken'])
  })

  it('preselects the category from the link', async () => {
    renderAt(paths.adminItems('lungenautomaten'), 'manage')
    expect(await findIon(() => ionSelect('Kategorie'))).toHaveValue('lungenautomaten')
    expect(await findIon(() => ionItem('LA 01'))).toBeInTheDocument()
    expect(ionItem('Maske 01')).toBeNull()
  })

  it('refuses a user without manage anywhere', async () => {
    renderAt(paths.adminItems(), 'check')
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('creates an item with last checked dates of the selected category', async () => {
    renderAt(paths.itemNew('masken'), 'manage')
    typeInto(await lastChecked('Maskenprüfung'), '2026-01-15')
    expect(screen.queryByLabelText('Zuletzt geprüft am (Jahresprüfung)')).not.toBeInTheDocument()
    set('Bezeichnung', 'Maske 07')
    choose(ionSelect('Ausführung')!, '5-Punkt')
    set('Seriennummer', 'DR-07')
    set('Code', 'M-007')
    set('Hergestellt am', '2026-02-01')
    fireEvent.click(ionButton('Gerät anlegen')!)
    expect(await screen.findByRole('heading', { name: 'Maske 07' })).toBeInTheDocument()
    expect(calls.createdItems).toEqual([
      {
        input: { categoryId: 'masken', name: 'Maske 07', variant: '5-Punkt', serial: 'DR-07', barcode: 'M-007', manufacturedOn: '2026-02-01', note: '', locationId: 'werkstatt' },
        lastChecked: { maskenpruefung: '2026-01-15' },
      },
    ])
  })

  it('creates one item on a double tap', async () => {
    renderAt(paths.itemNew('masken'), 'manage')
    await lastChecked('Maskenprüfung')
    set('Bezeichnung', 'Maske 07')
    choose(ionSelect('Ausführung')!, '5-Punkt')
    fireEvent.click(ionButton('Gerät anlegen')!)
    fireEvent.click(ionButton('Gerät anlegen')!)
    await screen.findByRole('heading', { name: 'Maske 07' })
    expect(calls.createdItems).toHaveLength(1)
  })

  it('refuses a future last checked date', async () => {
    renderAt(paths.itemNew('masken'), 'manage')
    typeInto(await lastChecked('Maskenprüfung'), '2062-01-01')
    set('Bezeichnung', 'Maske 07')
    choose(ionSelect('Ausführung')!, '5-Punkt')
    fireEvent.click(ionButton('Gerät anlegen')!)
    expect(await screen.findByText('Datum darf nicht in der Zukunft liegen.')).toBeInTheDocument()
    expect(calls.createdItems).toEqual([])
  })

  it('explains a duplicate code and keeps the form', async () => {
    failing.barcode = true
    renderAt(paths.itemNew('masken'), 'manage')
    await lastChecked('Maskenprüfung')
    set('Bezeichnung', 'Maske 07')
    choose(ionSelect('Ausführung')!, '5-Punkt')
    fireEvent.click(ionButton('Gerät anlegen')!)
    expect(await screen.findByText('Code ist bereits vergeben.')).toBeInTheDocument()
    expect(screen.getByLabelText('Bezeichnung')).toHaveValue('Maske 07')
  })

  it('clears the form when the item exists but a check failed, so a retry cannot duplicate it', async () => {
    failing.initialChecks = true
    renderAt(paths.itemNew('masken'), 'manage')
    await lastChecked('Maskenprüfung')
    set('Bezeichnung', 'Maske 07')
    choose(ionSelect('Ausführung')!, '5-Punkt')
    fireEvent.click(ionButton('Gerät anlegen')!)
    expect(await screen.findByText('Gerät angelegt, aber nicht alle Prüfungen gespeichert.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Bezeichnung')).toHaveValue(''))
  })

  it('edits an item from its page', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'manage')
    fireEvent.click(await findIon(() => ionButton('Bearbeiten')))
    const name = await screen.findByLabelText('Bezeichnung')
    expect(name).toHaveValue('Maske 01')
    expect(screen.getByLabelText('Code')).toHaveValue('M-001')
    typeInto(name, 'Maske 1')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedItems).toHaveLength(1))
    expect(calls.updatedItems[0]).toEqual({
      itemId: 'm01',
      input: { name: 'Maske 1', variant: '5-Punkt', serial: 'DR-4711-01', barcode: 'M-001', manufacturedOn: '2016-03-01', note: '', locationId: 'werkstatt' },
    })
  })

  it('saves a new Standort from the edit form as a move', async () => {
    renderAt(paths.itemEdit('m01'), 'manage')
    choose(await findIon(() => ionSelect('Standort')), 'rlf')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedItems).toHaveLength(1))
    expect(calls.moves).toEqual([{ itemId: 'm01', toLocationId: 'rlf' }])
  })

  it('makes no move when the Standort stays', async () => {
    renderAt(paths.itemEdit('m01'), 'manage')
    typeInto(await screen.findByLabelText('Bezeichnung'), 'Maske 1')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedItems).toHaveLength(1))
    expect(calls.moves).toEqual([])
  })

  it('saves nothing else when the move fails', async () => {
    failing.move = true
    renderAt(paths.itemEdit('m01'), 'manage')
    choose(await findIon(() => ionSelect('Standort')), 'rlf')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Speichern fehlgeschlagen.')).toBeInTheDocument()
    expect(calls.updatedItems).toEqual([])
  })

  it('keeps the typed values after a failed edit, and a reload shows the saved ones', async () => {
    failing.barcode = true
    renderAt(paths.itemEdit('m01'), 'manage')
    const name = await screen.findByLabelText('Bezeichnung')
    expect(name).toHaveValue('Maske 01')
    typeInto(name, 'Maske 1')
    typeInto(screen.getByLabelText('Code'), 'M-002')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Code ist bereits vergeben.')).toBeInTheDocument()
    expect(screen.getByLabelText('Bezeichnung')).toHaveValue('Maske 1')
    expect(screen.getByLabelText('Code')).toHaveValue('M-002')
    expect(calls.updatedItems).toEqual([])

    cleanup()
    renderAt(paths.itemEdit('m01'), 'manage')
    expect(await screen.findByLabelText('Bezeichnung')).toHaveValue('Maske 01')
    expect(screen.getByLabelText('Code')).toHaveValue('M-001')
  })

  it('types codes and serial numbers without capitalisation or autocorrect', async () => {
    renderAt(paths.itemEdit('m01'), 'manage')
    expect(await screen.findByLabelText('Bezeichnung')).toHaveAttribute('autocapitalize', 'sentences')
    for (const label of ['Code', 'Seriennummer']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('autocapitalize', 'off')
      expect(screen.getByLabelText(label)).toHaveAttribute('autocorrect', 'off')
    }
    cleanup()
    renderAt(paths.recordUse, 'use')
    expect(await screen.findByLabelText('Code manuell eingeben')).toHaveAttribute('autocapitalize', 'off')
  })

  it('offers no editing below manage', async () => {
    renderAt(paths.itemEdit('m01'), 'check')
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('deletes an item without history after confirmation', async () => {
    renderAt(paths.itemEdit('m02'), 'manage')
    fireEvent.click(await findIon(() => ionButton('Gerät löschen')))
    expect(await screen.findByText('Maske 02 löschen?')).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    await waitFor(() => expect(calls.deletedItems).toEqual(['m02']))
    expect(await screen.findByRole('heading', { name: 'Atemschutzmasken' })).toBeInTheDocument()
  })

  it('keeps an item when deletion is dismissed', async () => {
    renderAt(paths.itemEdit('m02'), 'manage')
    fireEvent.click(await findIon(() => ionButton('Gerät löschen')))
    fireEvent.click(await findIon(() => alertButton('Abbrechen')))
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeInTheDocument())
    expect(calls.deletedItems).toEqual([])
  })

  it('offers no deletion once an item has history', async () => {
    renderAt(paths.itemEdit('m01'), 'manage')
    expect(await screen.findByText(historyNotice)).toBeInTheDocument()
    expect(button('Gerät löschen')).not.toBeInTheDocument()
  })

  it('explains when the server refuses because history appeared meanwhile', async () => {
    failing.deleteItem = true
    renderAt(paths.itemEdit('m02'), 'manage')
    fireEvent.click(await findIon(() => ionButton('Gerät löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    expect(await screen.findByText(historyNotice)).toBeInTheDocument()
    expect(calls.deletedItems).toEqual([])
  })

  it('requires a trigger for a check type', async () => {
    await openNewCheckType()
    set('Name', 'Sichtprüfung')
    fireEvent.click(ionButton('Prüfart anlegen')!)
    expect(await screen.findByText('Intervall oder „nach Verwendung“ angeben.')).toBeInTheDocument()
    expect(calls.createdCheckTypes).toEqual([])
  })

  it('creates one check type on a double tap', async () => {
    await openNewCheckType()
    set('Name', 'Sichtprüfung')
    set('Intervall in Monaten', '6')
    fireEvent.click(ionButton('Prüfart anlegen')!)
    fireEvent.click(ionButton('Prüfart anlegen')!)
    await waitFor(() => expect(calls.createdCheckTypes.length).toBeGreaterThan(0))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls.createdCheckTypes).toHaveLength(1)
  })

  it('creates a check type', async () => {
    await openNewCheckType()
    set('Name', 'Sichtprüfung')
    set('Intervall in Monaten', '6')
    fireEvent.click(screen.getByLabelText('nach Verwendung'))
    fireEvent.click(screen.getByLabelText('gilt auch als Maskenprüfung'))
    fireEvent.click(screen.getByLabelText('Standardprüfung'))
    fireEvent.click(ionButton('Prüfart anlegen')!)
    await waitFor(() => expect(calls.createdCheckTypes).toHaveLength(1))
    expect(calls.createdCheckTypes[0]).toEqual({
      categoryId: 'masken',
      name: 'Sichtprüfung',
      intervalMonths: 6,
      afterUse: true,
      isDefault: true,
      procedure: '',
      alsoSatisfies: ['maskenpruefung'],
    })
  })

  it('creates a check type that asks for measurements', async () => {
    await openNewCheckType()
    set('Name', 'Dichtheitsprüfung')
    set('Intervall in Monaten', '12')
    expect([...ionSelect('Ablauf')!.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Ohne Messwerte', 'Maske mit Messwerten', 'Lungenautomat mit Messwerten', 'Sammelprüfung'])
    choose(ionSelect('Ablauf')!, 'mask')
    fireEvent.click(ionButton('Prüfart anlegen')!)
    await waitFor(() => expect(calls.createdCheckTypes).toHaveLength(1))
    expect(calls.createdCheckTypes[0].procedure).toBe('mask')
  })

  it('shows the procedure of an existing check type and saves a change', async () => {
    data.checkTypes[0].procedure = 'mask'
    await openCheckTypes()
    fireEvent.click(await findIon(() => ionItem('Maskenprüfung')))
    expect(await findIon(() => ionSelect('Ablauf'))).toHaveValue('mask')
    choose(ionSelect('Ablauf')!, '')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedCheckTypes).toHaveLength(1))
    expect(calls.updatedCheckTypes[0].input.procedure).toBe('')
  })

  it('edits a check type, offering only others of its category', async () => {
    await openCheckTypes()
    fireEvent.click(screen.getByText('Maskenprüfung'))
    expect(await screen.findByLabelText('Name')).toHaveValue('Maskenprüfung')
    expect(screen.queryByLabelText('gilt auch als Maskenprüfung')).not.toBeInTheDocument()
    expect(screen.getByLabelText('gilt auch als 5-Jahres-Prüfung')).toBeInTheDocument()
    expect(screen.queryByLabelText('gilt auch als Jahresprüfung')).not.toBeInTheDocument()
    set('Intervall in Monaten', '24')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedCheckTypes).toHaveLength(1))
    expect(calls.updatedCheckTypes[0].input.intervalMonths).toBe(24)
  })

  it('shows and changes the default of a check type', async () => {
    data.checkTypes = data.checkTypes.map((t) => ({ ...t, isDefault: t.id === 'maskenpruefung' }))
    await openCheckTypes()
    expect(screen.getByText('Standard · alle 12 Monate · nach Verwendung')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Maskenprüfung'))
    const checkbox = await screen.findByLabelText('Standardprüfung')
    expect(checkbox).toBeChecked()
    fireEvent.click(checkbox)
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedCheckTypes).toHaveLength(1))
    expect(calls.updatedCheckTypes[0].input.isDefault).toBe(false)
  })

  it('explains why a used check type cannot be deleted', async () => {
    failing.deleteCheckType = true
    await openCheckTypes()
    fireEvent.click(screen.getByText('Maskenprüfung'))
    fireEvent.click(await findIon(() => ionButton('Prüfart löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    expect(await screen.findByText('Prüfart wird noch verwendet und kann nicht gelöscht werden.')).toBeInTheDocument()
  })
})

describe('record use from item detail', () => {
  it('opens the form for the item without the scan step', async () => {
    renderAt(paths.item('m01'), 'use')
    fireEvent.click(await findIon(() => ionButton('Verwendung erfassen')))
    expect(await screen.findByLabelText('Datum')).toBeInTheDocument()
    expect(screen.queryByLabelText('Code manuell eingeben')).not.toBeInTheDocument()
  })

  it('goes straight to the form when opened with a preselected item', async () => {
    renderAt(paths.recordUseFor('m03'), 'use')
    expect(await screen.findByLabelText('Datum')).toBeInTheDocument()
    expect(screen.getByText('Maske 03')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Gescannte Geräte' })).not.toBeInTheDocument()
  })

  it('never shows the form without the preselected item', async () => {
    let shownEmpty = false
    const observer = new MutationObserver(() => {
      shownEmpty ||= document.querySelector('.ui-hint strong')?.textContent === ''
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true })
    renderAt(paths.recordUseFor('m03'), 'use')
    await screen.findByText('Maske 03')
    observer.disconnect()
    expect(shownEmpty).toBe(false)
  })

  it('asks for the camera only once another device is to be added', async () => {
    renderAt(paths.recordUseFor('m03'), 'use')
    await screen.findByLabelText('Datum')
    expect(scannerStarted()).toBe(false)
    fireEvent.click(await findIon(() => ionButton('Weiteres Gerät hinzufügen')))
    expect(await screen.findByLabelText('Code manuell eingeben')).toBeInTheDocument()
    expect(scannerActive()).toBe(true)
    expect(within(screen.getByRole('list', { name: 'Gescannte Geräte' })).getByText('Maske 03')).toBeInTheDocument()
  })

  it('never asks for the camera when saving the preselected item', async () => {
    renderAt(paths.recordUseFor('m03'), 'use')
    await screen.findByLabelText('Datum')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(screen.queryByLabelText('Datum')).not.toBeInTheDocument())
    expect(scannerStarted()).toBe(false)
  })

  it('still starts with the scan step without a preselected item', async () => {
    renderAt(paths.recordUse, 'use')
    expect(await screen.findByLabelText('Code manuell eingeben')).toBeInTheDocument()
    expect(scannerActive()).toBe(true)
  })

  it('falls back to the scan step for an unknown preselected item', async () => {
    renderAt(paths.recordUseFor('gone'), 'use')
    expect(await screen.findByLabelText('Code manuell eingeben')).toBeInTheDocument()
    expect(scannerActive()).toBe(true)
  })
})

describe('code suggestions', () => {
  it('suggests active items matching the typed code', async () => {
    renderAt(paths.recordUse, 'use')
    const input = await screen.findByLabelText('Code manuell eingeben')
    typeInto(input, 'm-00')
    const suggestions = await screen.findByRole('list', { name: 'Vorschläge' })
    for (const n of ['01', '02', '03', '04', '05']) {
      expect(within(suggestions).getByText(`Maske ${n}`)).toBeInTheDocument()
    }
    expect(within(suggestions).queryByText('Maske 06')).not.toBeInTheDocument()
    expect(within(suggestions).queryByText('LA 01')).not.toBeInTheDocument()
  })

  it('adds a suggestion on click and clears the input', async () => {
    renderAt(paths.recordUse, 'use')
    const input = await screen.findByLabelText('Code manuell eingeben')
    typeInto(input, 'M-00')
    fireEvent.click(within(await screen.findByRole('list', { name: 'Vorschläge' })).getByText('Maske 03'))
    const list = screen.getByRole('list', { name: 'Gescannte Geräte' })
    await waitFor(() => expect(within(list).getByText('Maske 03')).toBeInTheDocument())
    expect(input).toHaveValue('')
    expect(screen.queryByRole('list', { name: 'Vorschläge' })).not.toBeInTheDocument()
  })
})

describe('category', () => {
  it('renders an item with nothing due', async () => {
    renderAt(paths.category('lungenautomaten'), 'use')
    expect(await screen.findByText('LA 02')).toBeInTheDocument()
  })

  it('leaves the setup to Verwaltung, also at manage level', async () => {
    renderAt(paths.category('masken'), 'manage')
    await screen.findByText('Maske 01')
    expect(button('Verwalten')).not.toBeInTheDocument()
  })

  it('hides retired items until toggled', async () => {
    renderAt(paths.category('masken'), 'use')
    expect(await screen.findByText('Maske 01')).toBeInTheDocument()
    expect(screen.queryByText('Maske 06')).not.toBeInTheDocument()
    fireEvent.click(await findIon(() => ionButton('Ausgeschiedene anzeigen')))
    expect(await screen.findByText('Maske 06')).toBeInTheDocument()
  })
})

// Ionic switches are driven by clicking the ion-toggle host; vite.config.ts makes their properties
// and events work under vitest. Real-browser behaviour is covered by `make e2e`.
describe('notification settings', () => {
  const open = async () => {
    renderAt(paths.settings, 'use')
    await screen.findByText('Erinnerungen')
  }
  const chipActive = (text: string) => ionChip(text)!.getAttribute('aria-pressed') === 'true'
  const secondLine = (label: string) => ionItem(label)!.querySelector('p')!.textContent
  const checked = (label: string) => ionToggle(label)!.getAttribute('aria-checked') === 'true'
  const flip = async (label: string) => fireEvent.click(await findIon(() => ionToggle(label)))
  const enabled = { id: 'n1', categoryId: 'masken', timings: [14, 3, 0], weeklyOverdue: true }
  // Every group has empty live regions from the start; the message goes into the matching one.
  const announced = (role: 'alert' | 'status') =>
    waitFor(() => {
      const region = screen.getAllByRole(role).find((el) => el.textContent?.trim())
      if (!region) throw new Error(`no ${role} with text`)
      return region
    })

  it('has empty live regions before any action', async () => {
    await open()
    await findIon(() => ionItem('Nicht stören'))
    const statuses = screen.getAllByRole('status')
    const alerts = screen.getAllByRole('alert')
    expect(statuses.length).toBeGreaterThanOrEqual(3)
    expect(alerts.length).toBeGreaterThanOrEqual(3)
    expect([...statuses, ...alerts].every((el) => el.textContent === '')).toBe(true)
  })

  it('lists each permitted category with a switch, off without a setting', async () => {
    await open()
    await findIon(() => ionItem('Atemschutzmasken'))
    expect(secondLine('Atemschutzmasken')).toBe('Aus')
    expect(secondLine('Lungenautomaten')).toBe('Aus')
    expect(checked('Atemschutzmasken')).toBe(false)
    expect(checked('Lungenautomaten')).toBe(false)
    expect(ionChip('14')).toBeNull()
    expect(ionItem('Wöchentlich bei Überfälligem')).toBeNull()
  })

  it('says why there are no reminders without a permitted category', async () => {
    data.categories = []
    await open()
    expect(await screen.findByText('Noch keine Kategorie freigegeben, daher keine Erinnerungen.')).toBeInTheDocument()
    expect(ionItem('Atemschutzmasken')).toBeNull()
    expect(await findIon(() => ionToggle('Nicht stören'))).not.toBeNull()
  })

  it('summarizes a category that is on and shows its reminders', async () => {
    notificationState.settings = [enabled]
    await open()
    await findIon(() => ionChip('14'))
    expect(secondLine('Atemschutzmasken')).toBe('14, 3 Tage vorher · Am Tag · wöchentlich')
    expect(secondLine('Lungenautomaten')).toBe('Aus')
    expect(ionItem('Erinnerung vor Fälligkeit')).not.toBeNull()
    expect(['30', '14', '7', '3', '1', 'Am Tag'].map(chipActive)).toEqual([false, true, false, true, false, true])
    expect(checked('Atemschutzmasken')).toBe(true)
    expect(checked('Wöchentlich bei Überfälligem')).toBe(true)
    expect(document.querySelectorAll('[data-slot="chip"]')).toHaveLength(6)
  })

  it('turning a category on creates its setting with chips', async () => {
    await open()
    await flip('Atemschutzmasken')
    await findIon(() => ionChip('14'))
    expect(['30', '14', '7', '3', '1', 'Am Tag'].map(chipActive)).toEqual([false, true, false, true, false, true])
    expect(notificationState.settings).toEqual([{ id: 'n1', categoryId: 'masken', timings: [14, 3, 0], weeklyOverdue: true }])
    expect(checked('Atemschutzmasken')).toBe(true)
    expect(secondLine('Atemschutzmasken')).toBe('14, 3 Tage vorher · Am Tag · wöchentlich')
  })

  it('turning a category off deletes the setting', async () => {
    notificationState.settings = [enabled]
    await open()
    await waitFor(() => expect(checked('Atemschutzmasken')).toBe(true))
    await flip('Atemschutzmasken')
    await waitFor(() => expect(notificationState.settings).toEqual([]))
    await waitFor(() => expect(ionChip('14')).toBeNull())
    expect(checked('Atemschutzmasken')).toBe(false)
    expect(secondLine('Atemschutzmasken')).toBe('Aus')
  })

  it('switching the weekly reminder saves it', async () => {
    notificationState.settings = [enabled]
    await open()
    await flip('Wöchentlich bei Überfälligem')
    await waitFor(() => expect(notificationState.settings[0].weeklyOverdue).toBe(false))
    await waitFor(() => expect(secondLine('Atemschutzmasken')).toBe('14, 3 Tage vorher · Am Tag'))
    expect(checked('Wöchentlich bei Überfälligem')).toBe(false)
  })

  it('flips a switch back when its save fails', async () => {
    await open()
    notificationState.failingSaves = true
    await flip('Atemschutzmasken')
    expect(await announced('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
    await waitFor(() => expect(checked('Atemschutzmasken')).toBe(false))
    expect(notificationState.settings).toEqual([])
    expect(secondLine('Atemschutzmasken')).toBe('Aus')
    expect(ionChip('14')).toBeNull()
  })

  it('toggling a chip saves the timings', async () => {
    notificationState.settings = [enabled]
    await open()
    fireEvent.click(await findIon(() => ionChip('7')))
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([14, 7, 3, 0]))
    await waitFor(() => expect(secondLine('Atemschutzmasken')).toBe('14, 7, 3 Tage vorher · Am Tag · wöchentlich'))
    fireEvent.click(ionChip('14')!)
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([7, 3, 0]))
  })

  it('offers a 30 day reminder', async () => {
    notificationState.settings = [enabled]
    await open()
    fireEvent.click(await findIon(() => ionChip('30')))
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([30, 14, 3, 0]))
    await waitFor(() => expect(secondLine('Atemschutzmasken')).toBe('30, 14, 3 Tage vorher · Am Tag · wöchentlich'))
  })

  it('offers the chips as toggle buttons that work with the keyboard', async () => {
    notificationState.settings = [enabled]
    await open()
    const user = userEvent.setup()
    const chip = await screen.findByRole('button', { name: '7', pressed: false })
    chip.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([14, 7, 3, 0]))
    const second = await screen.findByRole('button', { name: '14', pressed: true })
    second.focus()
    await user.keyboard(' ')
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([7, 3, 0]))
  })

  it('keeps timings outside the chips when a chip is toggled', async () => {
    notificationState.settings = [{ ...enabled, timings: [45, 3] }]
    await open()
    fireEvent.click(await findIon(() => ionChip('1')))
    await waitFor(() => expect(notificationState.settings[0].timings).toEqual([45, 3, 1]))
  })

  it('shows a failed save and goes back to what the server has', async () => {
    notificationState.settings = [enabled]
    await open()
    notificationState.failingSaves = true
    fireEvent.click(await findIon(() => ionChip('7')))
    expect(await announced('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
    await waitFor(() => expect(chipActive('7')).toBe(false))
    expect(notificationState.settings[0].timings).toEqual([14, 3, 0])
    expect(secondLine('Atemschutzmasken')).toBe('14, 3 Tage vorher · Am Tag · wöchentlich')
  })

  it('shows the default quiet time before anything is saved', async () => {
    await open()
    await findIon(() => ionItem('Nicht stören'))
    expect(secondLine('Nicht stören')).toBe('22:00 bis 07:00')
    expect(checked('Nicht stören')).toBe(true)
    expect(screen.getByLabelText('Von')).toHaveValue('22:00')
    expect(screen.getByLabelText('Bis')).toHaveValue('07:00')
    expect(ionButton('Ruhezeit speichern')).toBeNull()
  })

  it('shows no times while quiet time is off', async () => {
    notificationState.quiet = { from: '', until: '' }
    await open()
    await findIon(() => ionItem('Nicht stören'))
    expect(secondLine('Nicht stören')).toBe('Aus')
    expect(checked('Nicht stören')).toBe(false)
    expect(screen.queryByLabelText('Von')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Bis')).not.toBeInTheDocument()
  })

  it('turning quiet time off saves empty times', async () => {
    await open()
    await screen.findByLabelText('Von')
    await flip('Nicht stören')
    await waitFor(() => expect(notificationState.savedQuiet).toEqual([{ from: '', until: '' }]))
    await waitFor(() => expect(screen.queryByLabelText('Von')).not.toBeInTheDocument())
    expect(secondLine('Nicht stören')).toBe('Aus')
    expect(checked('Nicht stören')).toBe(false)
  })

  it('restores the entered times when quiet time is turned on again', async () => {
    await open()
    fireEvent.change(await screen.findByLabelText('Von'), { target: { value: '21:30' } })
    await waitFor(() => expect(secondLine('Nicht stören')).toBe('21:30 bis 07:00'))
    await flip('Nicht stören')
    await waitFor(() => expect(secondLine('Nicht stören')).toBe('Aus'))
    await flip('Nicht stören')
    await waitFor(() => expect(secondLine('Nicht stören')).toBe('21:30 bis 07:00'))
    expect(notificationState.savedQuiet.at(-1)).toEqual({ from: '21:30', until: '07:00' })
    expect(screen.getByLabelText('Von')).toHaveValue('21:30')
    expect(checked('Nicht stören')).toBe(true)
  })

  it('saves a changed quiet time right away', async () => {
    await open()
    fireEvent.change(await screen.findByLabelText('Von'), { target: { value: '21:30' } })
    await waitFor(() => expect(notificationState.savedQuiet).toEqual([{ from: '21:30', until: '07:00' }]))
    await waitFor(() => expect(secondLine('Nicht stören')).toBe('21:30 bis 07:00'))
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '06:00' } })
    await waitFor(() => expect(notificationState.savedQuiet).toHaveLength(2))
    expect(notificationState.savedQuiet[1]).toEqual({ from: '21:30', until: '06:00' })
  })

  it('puts the times back to the saved ones after a failed save', async () => {
    await open()
    notificationState.failingSaves = true
    fireEvent.change(await screen.findByLabelText('Von'), { target: { value: '21:30' } })
    expect(await announced('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
    await waitFor(() => expect(screen.getByLabelText('Von')).toHaveValue('22:00'))
    expect(secondLine('Nicht stören')).toBe('22:00 bis 07:00')
  })

  it('saves a time changed back while the first save is pending', async () => {
    notificationState.quiet = { from: '22:00', until: '07:00' }
    let release = () => {}
    notificationState.quietGate = new Promise<void>((resolve) => (release = resolve))
    await open()
    fireEvent.change(await screen.findByLabelText('Von'), { target: { value: '23:00' } })
    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '22:00' } })
    release()
    await waitFor(() => expect(notificationState.savedQuiet.at(-1)).toEqual({ from: '22:00', until: '07:00' }))
    await waitFor(() => expect(secondLine('Nicht stören')).toBe('22:00 bis 07:00'))
    expect(notificationState.quiet).toEqual({ from: '22:00', until: '07:00' })
    expect(screen.getByLabelText('Von')).toHaveValue('22:00')
  })

  it('saves nothing while a time is incomplete', async () => {
    await open()
    fireEvent.change(await screen.findByLabelText('Von'), { target: { value: '' } })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(notificationState.savedQuiet).toEqual([])
  })

  it('rejects equal times', async () => {
    await open()
    fireEvent.change(await screen.findByLabelText('Bis'), { target: { value: '22:00' } })
    expect(await announced('alert')).toHaveTextContent('Von und Bis dürfen nicht gleich sein.')
    expect(notificationState.savedQuiet).toEqual([])
    expect(screen.getByLabelText('Bis')).toHaveValue('22:00')
  })

  it('shows the install guide on iOS', async () => {
    pushState.support = 'needsInstall'
    await open()
    expect(await screen.findByText(/Zum Home-Bildschirm hinzufügen/)).toBeInTheDocument()
    expect(secondLine('Push-Nachrichten')).toBe('Aus')
    expect((ionToggle('Push-Nachrichten') as HTMLInputElement).disabled).toBe(true)
    expect(ionItem('Testnachricht senden')).toBeNull()
  })

  it('says when push is not set up', async () => {
    pushState.available = false
    await open()
    expect(await screen.findByText('Push ist auf diesem Server nicht eingerichtet.')).toBeInTheDocument()
    expect(secondLine('Push-Nachrichten')).toBe('Aus')
  })

  it('explains push that is off', async () => {
    await open()
    expect(await screen.findByText('Ohne Push auf diesem Gerät kommen keine Nachrichten an.')).toBeInTheDocument()
    expect(secondLine('Push-Nachrichten')).toBe('Aus')
    expect(checked('Push-Nachrichten')).toBe(false)
    expect(ionItem('Testnachricht senden')).toBeNull()
  })

  it('enables push on this device', async () => {
    await open()
    await flip('Push-Nachrichten')
    await waitFor(() => expect(pushState.calls).toContain('enablePush'))
    await waitFor(() => expect(secondLine('Push-Nachrichten')).toBe('Aktiv auf diesem Gerät'))
    expect(checked('Push-Nachrichten')).toBe(true)
    expect(ionItem('Testnachricht senden')).not.toBeNull()
  })

  it('says when permission was refused', async () => {
    pushState.denied = true
    await open()
    await flip('Push-Nachrichten')
    expect(await announced('alert')).toHaveTextContent('Benachrichtigungen sind im Browser blockiert.')
    await waitFor(() => expect(checked('Push-Nachrichten')).toBe(false))
    expect(secondLine('Push-Nachrichten')).toBe('Aus')
    expect(ionItem('Testnachricht senden')).toBeNull()
  })

  it('offers the test push when push is on', async () => {
    pushState.enabled = true
    await open()
    await findIon(() => ionItem('Testnachricht senden'))
    expect(secondLine('Push-Nachrichten')).toBe('Aktiv auf diesem Gerät')
    expect(screen.getByText('Dieses Gerät bekommt Erinnerungen, auch wenn die App geschlossen ist.')).toBeInTheDocument()
  })

  it('sends a test push', async () => {
    pushState.enabled = true
    await open()
    fireEvent.click(await findIon(() => ionItem('Testnachricht senden')))
    expect(await announced('status')).toHaveTextContent('Testnachricht an 1 Gerät gesendet.')
  })

  it('reports the rate limit of the test push', async () => {
    pushState.enabled = true
    pushState.tooMany = true
    await open()
    fireEvent.click(await findIon(() => ionItem('Testnachricht senden')))
    expect(await announced('alert')).toHaveTextContent('Zu viele Versuche. Bitte eine Minute warten.')
  })
})

describe('the setup of the material in Verwaltung', () => {
  it('is reached from Einstellungen by those who manage a category, without an admin area', async () => {
    signInAs('use', { masken: 'manage', lungenautomaten: 'use' })
    render(<App initialPath={paths.settings} />)
    fireEvent.click(await findIon(() => ionItem('Verwaltung')))
    await screen.findByRole('heading', { name: 'Verwaltung' })
    for (const [name, to] of [
      ['Geräte', paths.adminItems()],
      ['Prüfarten', paths.adminCheckTypes()],
      ['Standorte', paths.adminLocations],
      ['Sollbestand', paths.adminGoals()],
    ]) expect(await findIon(() => ionItem(name))).toHaveAttribute('href', to)
    expect(ionItem('Mitglieder')).toBeNull()
  })

  it('is not offered below manage', async () => {
    signInAs('check', undefined, ['transport'])
    render(<App initialPath={paths.admin} />)
    await findIon(() => ionItem('Beförderungspapier'))
    for (const name of ['Geräte', 'Prüfarten', 'Standorte', 'Sollbestand']) expect(ionItem(name)).toBeNull()
  })

  it('refuses each page below manage', async () => {
    for (const path of [paths.admin, paths.adminItems(), paths.adminCheckTypes(), paths.adminLocations, paths.adminGoals()]) {
      renderAt(path, 'check')
      expect(await screen.findByText('Keine Berechtigung.'), path).toBeInTheDocument()
      cleanup()
    }
  })

  it.each([
    ['/material/verwalten', 'Geräte'],
    ['/material/verwalten?kategorie=lungenautomaten&tab=pruefarten', 'Prüfarten'],
    ['/material/verwalten?tab=standorte', 'Standorte'],
  ])('leads from the old address %s to %s', async (path, title) => {
    renderAt(path, 'manage')
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    if (title === 'Prüfarten') expect(await findIon(() => ionSelect('Kategorie'))).toHaveValue('lungenautomaten')
  })

  it('switches the category of a list', async () => {
    renderAt(paths.adminItems(), 'manage')
    await findIon(() => ionItem('Maske 01'))
    choose(ionSelect('Kategorie')!, 'lungenautomaten')
    expect(await findIon(() => ionItem('LA 01'))).toBeInTheDocument()
    expect(ionItem('Maske 01')).toBeNull()
  })
})

describe('the lists of Verwaltung', () => {
  it('groups the pages, without a header for an empty group', async () => {
    signInAs('manage', undefined, ['members', 'categories', 'transport'])
    render(<App initialPath={paths.admin} />)
    const group = async (name: string) =>
      within(await screen.findByRole('region', { name })).getAllByRole('link').map((l) => l.getAttribute('href'))
    expect(await group('Mitglieder')).toEqual([paths.adminMembers])
    expect(await group('Material')).toEqual([paths.adminCategories, paths.adminItems(), paths.adminCheckTypes(), paths.adminUseKinds, paths.adminLocations, paths.adminGoals()])
    expect(await group('Dokumente')).toEqual([paths.adminTransport, paths.adminContact])
    cleanup()
    renderAt(paths.admin, 'manage')
    await screen.findByRole('region', { name: 'Material' })
    expect(screen.queryByRole('region', { name: 'Mitglieder' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Dokumente' })).toBeNull()
  })

  it('puts retired devices last and marks them', async () => {
    data.items = data.items.map((i) => (i.id === 'm01' ? { ...i, status: 'retired' as const } : i))
    renderAt(paths.adminItems('masken'), 'manage')
    const retired = await findIon(() => ionItem('Maske 01'))
    expect(retired).toHaveTextContent('Ausgeschieden')
    expect(ionItem('Maske 02')).not.toHaveTextContent('Ausgeschieden')
    const rows = [...document.querySelectorAll('a[data-slot="row"]')]
    expect(rows[rows.length - 1]).toHaveTextContent('Ausgeschieden')
    expect(rows.indexOf(retired)).toBeGreaterThan(rows.indexOf(ionItem('Maske 02')!))
  })
})

describe('Verwendungsarten in Verwaltung', () => {
  it('adds, renames, orders and deletes them', async () => {
    renderAt(paths.adminUseKinds, 'manage')
    fireEvent.click(await screen.findByRole('button', { name: 'Übung nach oben' }))
    await waitFor(() => expect(calls.useKindOrders).toEqual([['exercise', 'operation', 'other']]))
    typeInto(screen.getByLabelText('Name'), 'Schulung')
    fireEvent.click(ionButton('Verwendungsart anlegen')!)
    fireEvent.click(await screen.findByRole('button', { name: 'Schulung' }))
    typeInto(await screen.findByLabelText('Name'), 'Ausbildung')
    fireEvent.click(ionButton('Speichern')!)
    fireEvent.click(await screen.findByRole('button', { name: 'Ausbildung' }))
    fireEvent.click(await findIon(() => ionButton('Verwendungsart löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ausbildung' })).toBeNull())
    expect(data.useKinds.map((k) => k.name).sort()).toEqual(['Einsatz', 'Sonstiges', 'Übung'])
  })

  it('refuses a user below manage', async () => {
    renderAt(paths.adminUseKinds, 'check')
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('are offered when recording a use, the first one chosen', async () => {
    data.useKinds = [
      { id: 'operation', name: 'Einsatz', position: 2 },
      { id: 'k4', name: 'Schulung', position: 1 },
    ]
    renderAt(paths.recordUseFor('m01'), 'use')
    const kind = await findIon(() => ionSelect('Art'))
    expect(within(kind).getAllByRole('option').map((o) => o.textContent)).toEqual(['Schulung', 'Einsatz'])
    expect(kind).toHaveValue('k4')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.uses[0].input.kind).toBe('k4'))
  })
})

describe('Sollbestand in Verwaltung', () => {
  const goal = (locationId: string, variant: string, target: number) => ({ id: `${locationId}-${variant}`, categoryId: 'masken', locationId, variant, target })
  const region = (name: string) => screen.findByRole('region', { name })

  it('shows the targets per location in their order and saves them all at once', async () => {
    data.stockGoals = [goal('rlf', '5-Punkt', 7), goal('rlf', '2-Punkt', 7), goal('last', '5-Punkt', 3)]
    renderAt(paths.adminGoals('masken'), 'manage')
    const rlf = await region('RLF')
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['LAST', 'RLF', 'AS-Werkstatt'])
    expect(within(rlf).getByLabelText('5-Punkt (Soll)')).toHaveValue(7)
    typeInto(within(rlf).getByLabelText('5-Punkt (Soll)'), '8')
    typeInto(within(rlf).getByLabelText('2-Punkt (Soll)'), '')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
    expect(calls.savedStockGoals).toEqual([
      {
        categoryId: 'masken',
        goals: [
          { locationId: 'last', variant: '5-Punkt', target: 3 },
          { locationId: 'rlf', variant: '5-Punkt', target: 8 },
        ],
      },
    ])
    typeInto(within(await region('RLF')).getByLabelText('5-Punkt (Soll)'), '9')
    expect(screen.queryByText('Gespeichert.')).toBeNull()
  })

  it('says why a category without Ausführungen has no targets', async () => {
    renderAt(paths.adminGoals('lungenautomaten'), 'manage')
    expect(await screen.findByText(/hat keine Ausführungen/)).toBeInTheDocument()
    expect(ionButton('Speichern')).toBeNull()
  })
})

describe('Verwaltung: lists and the pages behind them', () => {
  const set = (label: string, value: string) => typeInto(screen.getByLabelText(label), value)

  it('shows the devices as a list with a button for a new one, not the form', async () => {
    renderAt(paths.adminItems(), 'manage')
    await findIon(() => ionItem('Maske 01'))
    expect(screen.queryByLabelText('Bezeichnung')).not.toBeInTheDocument()
    fireEvent.click(ionButton('Neues Gerät')!)
    expect(await screen.findByLabelText('Bezeichnung')).toHaveValue('')
    expect(ionButton('Gerät anlegen')).not.toBeNull()
  })

  it('opens the edit page of a device from the list', async () => {
    renderAt(paths.adminItems(), 'manage')
    fireEvent.click(await findIon(() => ionItem('Maske 01')))
    expect(await screen.findByLabelText('Bezeichnung')).toHaveValue('Maske 01')
    expect(ionButton('Speichern')).not.toBeNull()
  })

  it('takes the category of the list to the new device page', async () => {
    renderAt(paths.adminItems('lungenautomaten'), 'manage')
    await findIon(() => ionItem('LA 01'))
    fireEvent.click(ionButton('Neues Gerät')!)
    expect(await screen.findByLabelText('Zuletzt geprüft am (Jahresprüfung)')).toBeInTheDocument()
  })

  it('offers no new device page in a category below manage', async () => {
    signInAs('use', { masken: 'manage', lungenautomaten: 'use' })
    render(<App initialPath={paths.itemNew('lungenautomaten')} />)
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('shows the check types as a list with a button for a new one', async () => {
    renderAt(paths.adminCheckTypes('masken'), 'manage')
    await findIon(() => ionItem('Maskenprüfung'))
    expect(screen.queryByLabelText('Intervall in Monaten')).not.toBeInTheDocument()
    fireEvent.click(ionButton('Neue Prüfart')!)
    expect(await screen.findByLabelText('Name')).toHaveValue('')
    expect(ionButton('Prüfart anlegen')).not.toBeNull()
  })

  it('opens the edit page of a check type from the list', async () => {
    renderAt(paths.adminCheckTypes('masken'), 'manage')
    fireEvent.click(await findIon(() => ionItem('Maskenprüfung')))
    expect(await screen.findByLabelText('Name')).toHaveValue('Maskenprüfung')
    expect(ionButton('Prüfart löschen')).not.toBeNull()
  })

  it('returns to the check type list of the category after saving a new one', async () => {
    renderAt(paths.checkTypeNew('masken'), 'manage')
    await findIon(() => ionButton('Prüfart anlegen'))
    set('Name', 'Sichtprüfung')
    set('Intervall in Monaten', '6')
    fireEvent.click(ionButton('Prüfart anlegen')!)
    expect(await findIon(() => ionButton('Neue Prüfart'))).toBeInTheDocument()
    expect(calls.createdCheckTypes).toHaveLength(1)
  })

  it('offers no check type page below manage', async () => {
    renderAt(paths.checkTypeNew('masken'), 'check')
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })
})

describe('due list: nothing due', () => {
  const nothingDue = () => {
    data.items = data.items.map((i) => ({ ...i, dueState: 'ok' as const }))
  }

  it('keeps the Scannen action available when nothing is due', async () => {
    nothingDue()
    renderAt(paths.materialDue, 'use')
    expect(await screen.findByText('Nichts fällig.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Verwendung erfassen' }))
    expect(await screen.findByLabelText('Code manuell eingeben')).toBeInTheDocument()
  })

  it('shows no such card while something is due', async () => {
    renderAt(paths.materialDue, 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(screen.queryByText('Nichts fällig.')).not.toBeInTheDocument()
  })

  it('looks only at the chosen category', async () => {
    data.items = data.items.map((i) => (i.categoryId === 'lungenautomaten' ? { ...i, dueState: 'ok' as const } : i))
    renderAt(paths.materialDue, 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    fireEvent.click(await findIon(() => ionChip('Lungenautomaten')))
    expect(await screen.findByText('Nichts fällig.')).toBeInTheDocument()
  })

  it('leaves a list filtered by a notification to its own message', async () => {
    nothingDue()
    renderAt(paths.dueListOf(['m04']), 'use')
    expect(await screen.findByText('Alles aus dieser Benachrichtigung ist erledigt.')).toBeInTheDocument()
    expect(screen.queryByText('Nichts fällig.')).not.toBeInTheDocument()
  })
})

describe('due list: timeline', () => {
  const openTimeline = async () => {
    pinToday('2026-10-29')
    renderAt(paths.materialDue, 'check')
    fireEvent.click(await findIon(() => ionSegmentButton('Zeitplan')))
  }
  const month = (name: string) => screen.findByRole('region', { name: `Zeitplan: ${name}` })

  it('filters by a check type, or by the end of life', async () => {
    await openTimeline()
    await month('November 2026')
    for (const name of ['Alle', 'Maskenprüfung', '5-Jahres-Prüfung', 'Jahresprüfung', 'Lebensdauer']) expect(ionChip(name)).not.toBeNull()
    fireEvent.click(ionChip('Jahresprüfung')!)
    const november = await month('November 2026')
    expect(within(november).getByText('LA 01')).toBeInTheDocument()
    expect(within(november).queryByText('Maske 03')).not.toBeInTheDocument()
    fireEvent.click(ionChip('Lebensdauer')!)
    // The end of life is years away: one press of Mehr anzeigen reaches it.
    fireEvent.click(await findIon(() => ionButton('Mehr anzeigen')))
    expect(await month('März 2031')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Zeitplan: November 2026' })).not.toBeInTheDocument()
    fireEvent.click(ionChip('Alle')!)
    expect(await month('November 2026')).toBeInTheDocument()
  })

  it('groups the due dates by month, what is overdue first', async () => {
    await openTimeline()
    const overdue = await month('Überfällig')
    expect(within(overdue).getByText('Maske 01')).toBeInTheDocument()
    expect(within(overdue).getByText('Maske 05')).toBeInTheDocument()
    const november = await month('November 2026')
    expect(within(november).getByText('Maske 03')).toBeInTheDocument()
    expect(within(november).getByText('LA 01')).toBeInTheDocument()
    expect(within(await month('Juni 2027')).getByText('Maske 04')).toBeInTheDocument()
  })

  it('names the check and the date in a row, and a row opens the device', async () => {
    await openTimeline()
    const november = await month('November 2026')
    expect(within(november).getByText(/Maskenprüfung · 2026-11-08/)).toBeInTheDocument()
    fireEvent.click(within(november).getByText('Maske 03'))
    expect(await screen.findByRole('heading', { name: 'Maske 03' })).toBeInTheDocument()
  })

  it('shows later months only on request', async () => {
    await openTimeline()
    await month('Juni 2027')
    expect(screen.queryByRole('region', { name: 'Zeitplan: Mai 2028' })).not.toBeInTheDocument()
    fireEvent.click(await findIon(() => ionButton('Mehr anzeigen')))
    expect(await month('Mai 2028')).toBeInTheDocument()
  })

  it('shows no category chips and no category list', async () => {
    await openTimeline()
    await month('Überfällig')
    expect(ionChip('Atemschutzmasken')).toBeNull()
    expect(screen.queryByText('Kategorien')).not.toBeInTheDocument()
  })

  it('shows every category, whatever chip was chosen before', async () => {
    pinToday('2026-10-29')
    renderAt(paths.materialDue, 'check')
    fireEvent.click(await findIon(() => ionChip('Atemschutzmasken')))
    fireEvent.click(await findIon(() => ionSegmentButton('Zeitplan')))
    expect(within(await month('November 2026')).getByText('LA 01')).toBeInTheDocument()
  })

  it('brings the chips back with the due view', async () => {
    await openTimeline()
    await month('Überfällig')
    fireEvent.click(await findIon(() => ionSegmentButton('Fällig')))
    expect(await findIon(() => ionChip('Alle'))).toBeInTheDocument()
  })

  it('goes back to what is due now', async () => {
    await openTimeline()
    await month('Überfällig')
    fireEvent.click(await findIon(() => ionSegmentButton('Fällig')))
    expect(await screen.findByRole('region', { name: 'Fällige Geräte' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Zeitplan: Überfällig' })).not.toBeInTheDocument()
  })

  it('is not offered on a list filtered by a notification', async () => {
    renderAt(paths.dueListOf(['m01']), 'use')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(ionSegmentButton('Zeitplan')).toBeNull()
  })
})

describe('due list: title', () => {
  it('follows the open view', async () => {
    pinToday('2026-10-29')
    renderAt(paths.materialDue, 'check')
    expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
    fireEvent.click(await findIon(() => ionSegmentButton('Zeitplan')))
    expect(await screen.findByRole('heading', { name: 'Zeitplan' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Fällig' })).not.toBeInTheDocument()
    fireEvent.click(ionSegmentButton('Fällig')!)
    expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
  })
})

// A check is green wherever it is started or saved; recording a use is red.
describe('the check action', () => {
  it('is green on the row of the due list and on the check form', async () => {
    renderAt(paths.materialDue, 'check')
    await screen.findByText('Maske 02')
    const button = ionItem('Maske 02')!.querySelector<HTMLElement>('.item-row-check')!
    expect(button).toHaveClass('text-check-text')
    fireEvent.click(button)
    await findIon(() => ionSelect('Prüfart'))
    expect(ionButton('Speichern')).toHaveAttribute('data-variant', 'check')
  })
})

describe('mask mount variants and location stock evaluation', () => {
  it('requires choosing either 5-Punkt or 2-Punkt on a mask and displays it on the item page', async () => {
    renderAt(paths.itemNew('masken'), 'manage')
    typeInto(await screen.findByLabelText('Bezeichnung'), 'N28')
    const variantSelect = await findIon(() => ionSelect('Ausführung'))
    expect([...variantSelect.querySelectorAll('option:not([hidden])')].map((o) => o.textContent)).toEqual(['5-Punkt', '2-Punkt'])
    fireEvent.click(ionButton('Gerät anlegen')!)
    await waitFor(() => expect(variantSelect).toHaveAttribute('aria-invalid', 'true'))
    expect(calls.createdItems).toEqual([])
    choose(variantSelect, '5-Punkt')
    typeInto(screen.getByLabelText('Code'), '523133')
    fireEvent.click(ionButton('Gerät anlegen')!)
    expect(await screen.findByRole('heading', { name: 'N28' })).toBeInTheDocument()
    expect(calls.createdItems[0].input.variant).toBe('5-Punkt')
    expect(screen.getByText('Ausführung: 5-Punkt')).toBeInTheDocument()
  })

  it('hides the mount variant select for categories without variants', async () => {
    renderAt(paths.itemNew('lungenautomaten'), 'manage')
    await screen.findByLabelText('Bezeichnung')
    expect(ionSelect('Ausführung')).toBeNull()
  })

  it('shows per-location stock grouped by mount type, read-only also at manage level', async () => {
    data.items[0].variant = '5-Punkt' // m01 werkstatt
    data.items[1].variant = '2-Punkt' // m02 last
    data.items[2].variant = '5-Punkt' // m03 rlf
    data.items[3].variant = '2-Punkt' // m04 rlf
    data.stockGoals = [
      { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 7 },
      { id: 'g2', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 7 },
      { id: 'g3', categoryId: 'masken', locationId: 'last', variant: '5-Punkt', target: 3 },
      { id: 'g4', categoryId: 'masken', locationId: 'last', variant: '2-Punkt', target: 3 },
    ]

    renderAt(paths.category('masken'), 'manage')
    await screen.findByText('Maske 01')
    fireEvent.click(await findIon(() => ionSegmentButton('Bestand')))

    const rlf = await screen.findByRole('region', { name: 'RLF' })
    expect(within(rlf).getByText('5-Punkt')).toBeInTheDocument()
    expect(within(rlf).getByText('2-Punkt')).toBeInTheDocument()
    expect(within(rlf).getAllByText('1 / 7')).toHaveLength(2)

    const last = screen.getByRole('region', { name: 'LAST' })
    expect(within(last).getByText('0 / 3')).toBeInTheDocument()
    expect(within(last).getByText('1 / 3')).toBeInTheDocument()

    // The targets are set in Verwaltung.
    expect(ionButton('Sollbestand bearbeiten')).toBeNull()
  })

  it('notes an overdue mask under its row in the category stock', async () => {
    data.items[0] = { ...data.items[0], variant: '5-Punkt', locationId: 'rlf' } // m01 is overdue
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 2 }]
    renderAt(paths.category('masken'), 'use')
    await screen.findByText('Maske 01')
    fireEvent.click(await findIon(() => ionSegmentButton('Bestand')))
    expect(within(await screen.findByRole('region', { name: 'RLF' })).getByText(/1 überfällig/)).toBeInTheDocument()
  })

  it('shows stock evaluation to non-manage users', async () => {
    renderAt(paths.category('masken'), 'use')
    await screen.findByText('Maske 01')
    fireEvent.click(await findIon(() => ionSegmentButton('Bestand')))
    expect(await screen.findByRole('region', { name: 'RLF' })).toBeInTheDocument()
  })

  it('allows clearing an orphaned variant when a category no longer uses variants', async () => {
    data.items[6].variant = '5-Punkt' // LA 01 in lungenautomaten (which has no variants)
    renderAt(paths.itemEdit('l01'), 'manage')
    const variantSelect = await findIon(() => ionSelect('Ausführung'))
    expect([...variantSelect.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Keine Ausführung', '5-Punkt'])
    choose(variantSelect, '')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.updatedItems).toHaveLength(1))
    expect(calls.updatedItems[0].input.variant).toBe('')
  })
})

describe('moves in the history', () => {
  it('shows a move without a correction link', async () => {
    data.history.unshift({ id: 'move1', itemId: 'm01', date: '2026-10-22', kind: 'move', title: 'Umgelagert: RLF → AS-Werkstatt', detail: 'Hans' })
    signInAs('manage', undefined, ['corrections'])
    render(<App initialPath={`${paths.item('m01')}?ansicht=verlauf`} />)
    const title = await screen.findByText('Umgelagert: RLF → AS-Werkstatt')
    expect(title.closest('a')).toBeNull()
    expect(screen.getByText('Einsatz').closest('a')).not.toBeNull()
  })
})

describe('material views', () => {
  it('opens Fällig for a Gerätewart', async () => {
    renderAt(paths.dueList, 'check')
    expect(await screen.findByRole('heading', { name: 'Fällig' })).toBeInTheDocument()
    expect(ionSegmentButton('Fällig')).toHaveAttribute('aria-selected', 'true')
  })

  it('opens Bestand for a member who only records uses', async () => {
    renderAt(paths.dueList, 'use')
    expect(await screen.findByRole('heading', { name: 'Bestand' })).toBeInTheDocument()
    expect(ionSegmentButton('Bestand')).toHaveAttribute('aria-selected', 'true')
  })

  it('offers no Zeitplan to a member who only records uses', async () => {
    renderAt(paths.materialStock, 'use')
    await findIon(() => ionButton('Verwendung erfassen'))
    expect(ionSegmentButton('Fällig')).not.toBeNull()
    expect(ionSegmentButton('Zeitplan')).toBeNull()
  })

  it('sends such a member from the address of Zeitplan to Bestand', async () => {
    renderAt(paths.materialTimeline, 'use')
    expect(await screen.findByRole('heading', { name: 'Bestand' })).toBeInTheDocument()
  })

  it('forwards an old notification link to Fällig with its filter', async () => {
    renderAt('/material?geraete=m01', 'use')
    const section = await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(within(section).getByText('Maske 01')).toBeInTheDocument()
    expect(within(section).queryByText('Maske 02')).not.toBeInTheDocument()
  })

  it('links notifications to Fällig', () => {
    expect(paths.dueListOf(['a', 'b'])).toBe('/material/faellig?geraete=a,b')
  })

  it('counts what is overdue or due today on the Fällig switch', async () => {
    renderAt(paths.materialTimeline, 'check')
    await screen.findByRole('heading', { name: 'Zeitplan' })
    // Maske 01 and 05 are overdue, Maske 02 is due today.
    await waitFor(() => expect(ionSegmentButton('Fällig')).toHaveAttribute('data-count', '3'))
    expect(ionSegmentButton('Fällig')).toHaveAccessibleName('Fällig, 3')
    expect(ionSegmentButton('Zeitplan')).not.toHaveAttribute('data-count')
  })

  it('switches between the views', async () => {
    renderAt(paths.materialDue, 'check')
    fireEvent.click(await findIon(() => ionSegmentButton('Bestand')))
    expect(await screen.findByRole('heading', { name: 'Bestand' })).toBeInTheDocument()
    fireEvent.click(ionSegmentButton('Zeitplan')!)
    expect(await screen.findByRole('heading', { name: 'Zeitplan' })).toBeInTheDocument()
  })

  it('shows no stock chart and no category list on Fällig', async () => {
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 7 }]
    renderAt(paths.materialDue, 'check')
    await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(screen.queryByRole('region', { name: 'Atemschutzmasken pro Fahrzeug' })).not.toBeInTheDocument()
    expect(screen.queryByText('Kategorien')).not.toBeInTheDocument()
  })

  it('flags an overdue item on a vehicle in its row', async () => {
    data.items[0] = { ...data.items[0], locationId: 'rlf' }
    renderAt(paths.materialDue, 'check')
    const section = await screen.findByRole('region', { name: 'Fällige Geräte' })
    expect(within(section).getByText('im RLF')).toBeInTheDocument()
    // Maske 05 is overdue too, but in the workshop.
    expect(within(section).queryAllByText(/^im /)).toHaveLength(1)
  })
})

describe('Bestand', () => {
  const goals = () => {
    data.stockGoals = [
      { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 2 },
      { id: 'g2', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 1 },
      { id: 'g3', categoryId: 'masken', locationId: 'last', variant: '2-Punkt', target: 1 },
    ]
  }
  const card = (name: string) => screen.findByRole('region', { name })

  it('shows one card per vehicle, by name, with its gaps or that it is complete', async () => {
    goals()
    renderAt(paths.materialStock, 'check')
    const rlf = await card('RLF')
    expect(within(rlf).getByText('1 fehlt')).toBeInTheDocument()
    expect(within(await card('LAST')).getByText('Vollständig')).toBeInTheDocument()
    const names = [...document.querySelectorAll('.vehicle-card')].map((c) => c.getAttribute('aria-label'))
    expect(names).toEqual(['LAST', 'RLF', 'AS-Werkstatt'])
    expect(within(rlf).getByText('Atemschutzmasken')).toBeInTheDocument()
    expect(within(rlf).getByRole('link', { name: 'RLF' })).toHaveAttribute('href', paths.vehicleStock('rlf'))
  })

  it('warns about an overdue mask on a vehicle before its gaps', async () => {
    goals()
    data.items[0] = { ...data.items[0], locationId: 'rlf' }
    renderAt(paths.materialStock, 'check')
    const rlf = await card('RLF')
    const warning = within(rlf).getByText('1 überfällig oder defekt im Fahrzeug')
    expect(warning.compareDocumentPosition(within(rlf).getByText('1 fehlt')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rlf).toHaveAttribute('data-tone', 'danger')
    expect(within(rlf).getByText('1 überfällig')).toBeInTheDocument()
  })

  it('shows the workshop without a goal, with no warning for what waits there for a check', async () => {
    renderAt(paths.materialStock, 'check')
    const workshop = await card('AS-Werkstatt') // Maske 01 is overdue and in the workshop
    expect(within(workshop).getByText('Kein Soll')).toBeInTheDocument()
    expect(within(workshop).getByText(/1 überfällig/)).toBeInTheDocument()
    expect(within(workshop).queryByText(/überfällig oder defekt im Fahrzeug/)).not.toBeInTheDocument()
    expect(workshop).not.toHaveAttribute('data-tone', 'danger')
  })

  it('counts every missing and every unusable mask on the switch, over all vehicles', async () => {
    data.stockGoals = [
      { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 4 },
      { id: 'g2', categoryId: 'masken', locationId: 'last', variant: '2-Punkt', target: 3 },
    ]
    // Maske 01 is overdue on the RLF. Maske 05 is defective in the workshop, where it belongs.
    data.items = data.items.map((i) => (i.id === 'm01' ? { ...i, locationId: 'rlf' } : i))
    renderAt(paths.materialStock, 'check')
    // RLF: 3 of 4 missing and one unusable; LAST: 2 of 3 missing.
    await waitFor(() => expect(ionSegmentButton('Bestand')).toHaveAttribute('data-count', '6'))
  })

  it('says when a vehicle has items but no goal', async () => {
    renderAt(paths.materialStock, 'check')
    expect(within(await card('RLF')).getByText('Kein Soll')).toBeInTheDocument()
  })

  it('lists stock items without a location separately', async () => {
    data.items[3] = { ...data.items[3], locationId: undefined }
    renderAt(paths.materialStock, 'check')
    expect(within(await card('Ohne Standort')).getByText('1 Gerät ohne Standort')).toBeInTheDocument()
  })

  it('has no card for items without a location when every item has one', async () => {
    renderAt(paths.materialStock, 'check')
    await card('RLF')
    expect(screen.queryByRole('region', { name: 'Ohne Standort' })).not.toBeInTheDocument()
  })

  it('lists the categories below the vehicles', async () => {
    renderAt(paths.materialStock, 'check')
    await card('RLF')
    expect(screen.getByText('Kategorien')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lungenautomaten' })).toHaveAttribute('href', paths.category('lungenautomaten'))
  })

  it('explains an empty Bestand', async () => {
    data.categories = data.categories.map(({ variants: _, ...c }) => c)
    renderAt(paths.materialStock, 'manage')
    expect(await screen.findByText('Noch kein Bestand eingerichtet.')).toBeInTheDocument()
    expect(ionButton('Verwalten')).toBeNull()
  })

  it('starts with recording a use for members who only record uses', async () => {
    renderAt(paths.materialStock, 'use')
    await card('RLF')
    fireEvent.click(ionButton('Verwendung erfassen')!)
    expect(await screen.findByRole('heading', { name: 'Verwendung erfassen' })).toBeInTheDocument()
  })

  it('shows no record-use card before the levels are known', async () => {
    signInAs('check')
    let release = () => {}
    levelsHeld.until = new Promise((r) => (release = r))
    render(<App initialPath={paths.materialStock} />)
    await card('RLF')
    expect(ionButton('Verwendung erfassen')).toBeNull()
    release()
  })

  it('shows a vehicle with an extra unusable mask as complete, in a warning card', async () => {
    goals()
    data.items[0] = { ...data.items[0], locationId: 'last' }
    renderAt(paths.materialStock, 'check')
    const last = await card('LAST')
    expect(last).toHaveAttribute('data-tone', 'danger')
    expect(within(last).getByText('Vollständig')).toHaveAttribute('data-tone', 'ok')
  })

  it('has no record-use card for a Gerätewart', async () => {
    renderAt(paths.materialStock, 'check')
    await card('RLF')
    expect(ionButton('Verwendung erfassen')).toBeNull()
  })
})

describe('vehicles on Start', () => {
  const cards = () => [...document.querySelectorAll('.vehicle-card')].map((c) => c.getAttribute('aria-label'))
  const rlfGoal = () => {
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 2 }]
  }

  it('shows the vehicles with a target below the tiles', async () => {
    rlfGoal()
    renderAt(paths.start, 'use')
    const rlf = await screen.findByRole('region', { name: 'RLF' })
    expect(within(rlf).getByText('1 fehlt')).toBeInTheDocument()
    // LAST and the workshop have no target.
    expect(cards()).toEqual(['RLF'])
  })

  it('opens the vehicle and comes back to Start', async () => {
    rlfGoal()
    renderAt(paths.start, 'use')
    fireEvent.click(within(await screen.findByRole('region', { name: 'RLF' })).getByRole('link', { name: 'RLF' }))
    expect(await screen.findByRole('heading', { name: 'RLF' })).toBeInTheDocument()
    const back = screen.getByRole('button', { name: 'Zurück' })
    expect(back).toHaveTextContent('Start')
    fireEvent.click(back)
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeInTheDocument()
  })

  it('shows none without a target', async () => {
    data.stockGoals = []
    renderAt(paths.start, 'use')
    expect(await screen.findByRole('heading', { name: 'Start' })).toBeInTheDocument()
    await waitFor(() => expect(ionTab('Material')).not.toBeNull())
    expect(cards()).toEqual([])
  })

  it('keeps the tiles and says so when the vehicles cannot be loaded', async () => {
    failing.reads = true
    renderAt(paths.start, 'use')
    expect(await screen.findByText(/Keine Verbindung/)).toBeInTheDocument()
    expect(screen.getByText('Druckluftflaschen, funktioniert offline')).toBeInTheDocument()
  })
})

describe('vehicle stock', () => {
  const setUp = () => {
    data.stockGoals = [
      { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 2 },
      { id: 'g2', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 1 },
    ]
    // Maske 01 is overdue and on the vehicle; Maske 07 is valid and waits in the workshop.
    data.items[0] = { ...data.items[0], locationId: 'rlf' }
    data.items.push({ ...data.items[2], id: 'm07', name: 'Maske 07', locationId: 'werkstatt', dueState: 'ok' })
  }
  const section = (name: string) => screen.findByRole('region', { name })
  const rowNames = (el: HTMLElement) => [...el.querySelectorAll('[data-slot="row"] h3')].map((h) => h.textContent)

  // The rows of each list in a section, by the header of the list.
  const groupsOf = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLElement>('[data-slot="list"]')].map((list) => [list.querySelector('[data-slot="list-header"]')?.textContent, rowNames(list)])

  it('groups what is on the vehicle and what is available by Ausführung', async () => {
    setUp()
    data.stockGoals = data.stockGoals.map((g) => ({ ...g, target: 5 }))
    data.items = data.items.map((i) => (i.id === 'm02' ? { ...i, locationId: 'werkstatt' } : i))
    data.items.push({ ...data.items[2], id: 'm08', name: 'Maske 08', variant: '' })
    renderAt(paths.vehicleStock('rlf'), 'use')
    expect(groupsOf(await section('Im Fahrzeug: Atemschutzmasken'))).toEqual([
      ['Im Fahrzeug · 5-Punkt', ['Maske 01', 'Maske 03']],
      ['Im Fahrzeug · 2-Punkt', ['Maske 04']],
      ['Im Fahrzeug · Ohne Ausführung', ['Maske 08']],
    ])
    expect(groupsOf(await section('Verfügbar: Atemschutzmasken'))).toEqual([
      ['Verfügbar · 5-Punkt', ['Maske 07']],
      ['Verfügbar · 2-Punkt', ['Maske 02']],
    ])
  })

  it('lists what is available by the next due date, the nearest first', async () => {
    setUp()
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 9 }, { id: 'g2', categoryId: 'masken', locationId: 'last', variant: '5-Punkt', target: 1 }]
    const spare = (id: string, locationId: string, date?: string) => ({
      ...data.items[2], id, name: `Reserve ${id}`, locationId, dueState: 'ok' as const,
      dues: date ? [{ kind: 'check' as const, checkTypeId: 'maskenpruefung', label: 'Maskenprüfung', date, state: 'ok' as const }] : [],
    })
    data.items = data.items.filter((i) => i.id !== 'm07')
    // LAST has one more than its goal: it offers the one due first.
    data.items.push(spare('a', 'werkstatt'), spare('b', 'werkstatt', '2027-09-01'), spare('c', 'last', '2027-08-01'), spare('d', 'last', '2027-05-01'), spare('e', 'werkstatt', '2027-03-01'))
    renderAt(paths.vehicleStock('rlf'), 'use')
    expect(rowNames(await section('Verfügbar: Atemschutzmasken'))).toEqual(['Reserve e', 'Reserve d', 'Reserve b', 'Reserve a'])
  })

  it('shows a state under Verfügbar only when it is not OK', async () => {
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 4 }]
    data.items = data.items.map((i) => {
      if (i.id === 'm01') return { ...i, dueState: 'ok', variant: '2-Punkt' }
      if (i.id === 'm02') return { ...i, dueState: 'dueSoon', locationId: 'werkstatt' }
      return i
    })
    renderAt(paths.vehicleStock('rlf'), 'use')
    const offers = await screen.findByRole('region', { name: 'Verfügbar: Atemschutzmasken' })
    const row = (name: string) => within(offers).getByText(name).closest('[data-slot="row"]') as HTMLElement
    expect(within(row('Maske 01')).queryByText('OK')).toBeNull()
    expect(within(row('Maske 02')).getByText('Bald fällig')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Im Fahrzeug: Atemschutzmasken' })).getByText('OK')).toBeInTheDocument()
  })

  it('names the next date of each item in the vehicle and of each that can fill a gap', async () => {
    data.stockGoals = [{ id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 3 }]
    data.items = data.items.map((i) => {
      if (i.id === 'm01') return { ...i, dueState: 'ok', dues: [{ kind: 'endOfLife', label: 'Lebensdauer', date: '2027-03-01', state: 'ok' }] }
      if (i.id === 'm04') return { ...i, status: 'defective', dues: [{ kind: 'defect', label: 'Mangel', date: '2026-10-01', state: 'overdue' }, ...i.dues] }
      return i
    })
    renderAt(paths.vehicleStock('rlf'), 'use')
    const here = await screen.findByRole('region', { name: 'Im Fahrzeug: Atemschutzmasken' })
    expect(within(here).getByText('Maskenprüfung: 2026-11-08')).toBeInTheDocument()
    // A defect is not a date to plan with; the next one is.
    expect(within(here).getByText('Maskenprüfung: 2027-06-14')).toBeInTheDocument()
    const offers = screen.getByRole('region', { name: 'Verfügbar: Atemschutzmasken' })
    expect(within(offers).getByText('Lebensdauer: 2027-03-01')).toBeInTheDocument()
  })

  it('lists the masks on the vehicle with their state, unusable ones first', async () => {
    setUp()
    renderAt(paths.vehicleStock('rlf'), 'use')
    expect(await screen.findByRole('heading', { name: 'RLF' })).toBeInTheDocument()
    const here = await section('Im Fahrzeug: Atemschutzmasken')
    expect(rowNames(here)).toEqual(['Maske 01', 'Maske 03', 'Maske 04'])
    expect(within(here).getByText('Überfällig')).toBeInTheDocument()
  })

  it('takes an unusable mask to the workshop after asking', async () => {
    setUp()
    renderAt(paths.vehicleStock('rlf'), 'use')
    const here = await section('Im Fahrzeug: Atemschutzmasken')
    fireEvent.click(within(here).getByRole('button', { name: 'In Werkstatt' }))
    expect(await screen.findByText('Maske 01 von RLF nach AS-Werkstatt verschieben?')).toBeInTheDocument()
    fireEvent.click(alertButton('Verschieben')!)
    await waitFor(() => expect(calls.moves).toEqual([{ itemId: 'm01', toLocationId: 'werkstatt' }]))
    await waitFor(async () => expect(rowNames(await section('Im Fahrzeug: Atemschutzmasken'))).toEqual(['Maske 03', 'Maske 04']))
  })

  it('offers no workshop move for a valid mask', async () => {
    setUp()
    renderAt(paths.vehicleStock('rlf'), 'use')
    const here = await section('Im Fahrzeug: Atemschutzmasken')
    expect(within(here).getAllByRole('button', { name: 'In Werkstatt' })).toHaveLength(1)
  })

  it('says what is missing and loads a valid mask from the workshop', async () => {
    setUp()
    renderAt(paths.vehicleStock('rlf'), 'use')
    expect(within(await section('Fehlt: Atemschutzmasken')).getByText('1 × 5-Punkt')).toBeInTheDocument()
    const offer = await section('Verfügbar: Atemschutzmasken')
    expect(rowNames(offer)).toEqual(['Maske 07'])
    fireEvent.click(within(offer).getByRole('button', { name: 'Ins Fahrzeug' }))
    expect(await screen.findByText('Maske 07 von AS-Werkstatt nach RLF verschieben?')).toBeInTheDocument()
    fireEvent.click(alertButton('Verschieben')!)
    await waitFor(() => expect(calls.moves).toEqual([{ itemId: 'm07', toLocationId: 'rlf' }]))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Fehlt: Atemschutzmasken' })).not.toBeInTheDocument())
  })

  it('offers every valid mask elsewhere, not only as many as are missing', async () => {
    setUp()
    data.items.push({ ...data.items[2], id: 'm08', name: 'Maske 08', locationId: 'werkstatt', dueState: 'ok' })
    renderAt(paths.vehicleStock('rlf'), 'use')
    expect(rowNames(await section('Verfügbar: Atemschutzmasken'))).toEqual(['Maske 07', 'Maske 08'])
  })

  it('offers no workshop move on the workshop itself', async () => {
    setUp()
    data.stockGoals.push({ id: 'g4', categoryId: 'masken', locationId: 'werkstatt', variant: '5-Punkt', target: 1 })
    data.items[0] = { ...data.items[0], locationId: 'werkstatt' }
    renderAt(paths.vehicleStock('werkstatt'), 'use')
    const here = await section('Im Fahrzeug: Atemschutzmasken')
    expect(rowNames(here)).toContain('Maske 01')
    expect(within(here).queryByRole('button', { name: 'In Werkstatt' })).not.toBeInTheDocument()
  })

  it('shows an error when a move fails', async () => {
    setUp()
    failing.move = true
    renderAt(paths.vehicleStock('rlf'), 'use')
    fireEvent.click(within(await section('Im Fahrzeug: Atemschutzmasken')).getByRole('button', { name: 'In Werkstatt' }))
    fireEvent.click(await findIon(() => alertButton('Verschieben')))
    expect(await screen.findByRole('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
  })

  it('offers no move without a level in the category', async () => {
    setUp()
    signInAs('use', { lungenautomaten: 'use' })
    render(<App initialPath={paths.vehicleStock('rlf')} />)
    await section('Im Fahrzeug: Atemschutzmasken')
    expect(screen.queryByRole('button', { name: 'In Werkstatt' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ins Fahrzeug' })).not.toBeInTheDocument()
  })

  it('opens a mask from its row', async () => {
    setUp()
    renderAt(paths.vehicleStock('rlf'), 'use')
    fireEvent.click(within(await section('Im Fahrzeug: Atemschutzmasken')).getByText('Maske 04'))
    expect(await screen.findByRole('heading', { name: 'Maske 04' })).toBeInTheDocument()
  })

  it('says when the location does not exist', async () => {
    renderAt(paths.vehicleStock('gibt-es-nicht'), 'use')
    expect(await screen.findByText('Standort nicht gefunden.')).toBeInTheDocument()
  })

  it('opens from its card and leads back to Bestand', async () => {
    setUp()
    renderAt(paths.materialStock, 'use')
    fireEvent.click(within(await section('RLF')).getByRole('link', { name: 'RLF' }))
    expect(await screen.findByRole('heading', { name: 'RLF' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }))
    expect(await screen.findByRole('heading', { name: 'Bestand' })).toBeInTheDocument()
  })
})

describe('recording the check of a Lungenautomat', () => {
  const open = async () => {
    data.checkTypes = data.checkTypes.map((t) => (t.id === 'la-jahr' ? { ...t, procedure: 'regulator' as const } : t))
    renderAt(paths.recordCheck('l01'), 'check')
    await findIon(() => ionSelect('Prüfart'))
  }
  const low = 'Druck nach 60 s (mbar)'
  const medium = 'Niederdruck nach 60 s (mbar)'
  const start = 'Überdruck (mbar)'
  const end = 'Überdruck nach 15 s (mbar)'
  const field = (label: string) => screen.getByLabelText(label)
  const set = (label: string, value: string) => typeInto(field(label), value)
  const result = () => (ionSelect('Ergebnis') as HTMLSelectElement).value

  it('explains the three tests step by step', async () => {
    await open()
    expect(screen.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      'Gerät auf „Lungenautomat“ umstellen',
      'Ablasshahn etwas öffnen',
      'Lungenautomat an das Prüfgerät anschließen',
      'Lungenautomat schließen',
      'Ablasshahn schließen',
      'Druckgebläse kurz aufdrehen, bis der Niederdruck über 7,5 mbar liegt',
      'Mit dem Ablasshahn auf 7,5 mbar annähern',
      '60 Sekunden warten: Der Druck darf sich um höchstens 1 mbar ändern',
      'Ablasshahn öffnen, bis der Druck wieder auf 0 ist',
      'Ablasshahn schließen',
      'Lungenautomat schließen',
      'Schlauch an das Prüfgerät anschließen',
      'Lungenautomat an das Prüfgerät anschließen',
      'Der Niederdruck muss 0 sein',
      '60 Sekunden warten: Der Niederdruck darf um höchstens 8 mbar steigen',
      'Gerät auf „Maske“ umstellen',
      'Lungenautomat an die Maske anschließen',
      'Sauggebläse aufdrehen, bis der Lungenautomat öffnet',
      'Sauggebläse schließen',
      'Druck ablesen: Er muss zwischen 1 und 3,9 mbar liegen',
      '15 Sekunden warten: Der Druck darf sich um höchstens 0,2 mbar ändern',
    ])
  })

  it('has a countdown of its own for each test, where the waiting is', async () => {
    await open()
    expect(screen.getAllByRole('timer').map((t) => t.textContent)).toEqual(['60 s', '60 s', '15 s'])
    const order = [field(low), screen.getByText('Ablasshahn öffnen, bis der Druck wieder auf 0 ist'), field(medium), field(start), screen.getAllByRole('timer')[2], field(end)]
    for (const [i, element] of order.slice(1).entries()) {
      expect(order[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    fireEvent.click(within(screen.getByRole('group', { name: 'Countdown: Mit Mitteldruck' })).getByRole('button', { name: '60 s starten' }))
    expect(screen.getAllByRole('button', { name: 'Anhalten' })).toHaveLength(1)
  })

  it('suggests the result from all readings and names the missed limit', async () => {
    await open()
    expect(result()).toBe('passed')
    set(low, '6')
    expect(screen.getByText('Druck 6 mbar: nicht dicht (erlaubt 6,5 bis 8,5 mbar)')).toBeInTheDocument()
    expect(result()).toBe('defect')
    set(low, '7')
    set(medium, '8,5')
    expect(screen.getByText('Niederdruck 8,5 mbar: nicht dicht (höchstens 8 mbar)')).toBeInTheDocument()
    expect(result()).toBe('defect')
    set(medium, '2')
    set(start, '4')
    expect(screen.getByText('Überdruck 4 mbar: außerhalb von 1 bis 3,9 mbar')).toBeInTheDocument()
    set(start, '2')
    set(end, '1,5')
    expect(screen.getByText('Änderung 0,5 mbar: mehr als 0,2 mbar')).toBeInTheDocument()
    expect(result()).toBe('defect')
    set(end, '1,9')
    expect(result()).toBe('passed')
  })

  it('lets the Überdruck after 15 s follow the first one until it is changed', async () => {
    await open()
    set(start, '3')
    expect(field(end)).toHaveValue('3')
    set(end, '2,9')
    set(start, '3,1')
    expect(field(end)).toHaveValue('2,9')
  })

  it('saves the readings by name and shows them in the history', async () => {
    await open()
    set(low, '7,1')
    set(medium, '3')
    set(start, '2,5')
    set(end, '2,4')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.checks).toHaveLength(1))
    expect(calls.checks[0].input.readings).toEqual({ lowEnd: 7.1, mediumEnd: 3, staticStart: 2.5, staticEnd: 2.4 })
    expect(calls.checks[0].input.leakStartMbar).toBeUndefined()
    cleanup()
    renderAt(`${paths.item('l01')}?ansicht=verlauf`, 'check')
    expect(await screen.findByText(/Ohne Mitteldruck 7,5 → 7,1 mbar, mit Mitteldruck 0 → 3 mbar, Überdruck 2,5 → 2,4 mbar/)).toBeInTheDocument()
  })

  it('asks before it saves values nobody changed', async () => {
    await open()
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Werte unverändert übernehmen?')).toBeInTheDocument()
  })

  it('needs every reading, and none below 0', async () => {
    await open()
    set(medium, '')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte alle Messwerte eintragen.')).toBeInTheDocument()
    await waitFor(() => expect(field(medium)).toHaveAccessibleDescription('Bitte ausfüllen.'))
    set(medium, '-1')
    await waitFor(() => expect(field(medium)).toHaveAccessibleDescription('Der Druck kann nicht unter 0 liegen.'))
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte die Messwerte prüfen.')).toBeInTheDocument()
    expect(calls.checks).toEqual([])
  })
})

describe('Sammelprüfung', () => {
  const setUp = (level: Level = 'check') => {
    data.categories = [...data.categories, { id: 'platten', name: 'Trägerplatten' }]
    data.checkTypes = [...data.checkTypes, { id: 'hochdruck', categoryId: 'platten', name: 'Hochdruckprüfung', intervalMonths: 12, afterUse: false, isDefault: true, procedure: 'bulk', alsoSatisfies: [] }]
    const plate = (n: string, locationId: string, extra = {}) => ({ id: `p${n}`, categoryId: 'platten', name: `Platte ${n}`, barcode: `P-${n}`, locationId, status: 'active' as const, dueState: 'dueSoon' as const, dues: [], ...extra })
    data.items = [...data.items, plate('1', 'rlf'), plate('2', 'rlf'), plate('3', 'last'), plate('4', 'last', { status: 'retired' })]
    signInAs(level, { platten: level })
  }
  const open = async () => {
    setUp()
    render(<App initialPath={paths.bulkCheck('platten')} />)
    await screen.findByRole('region', { name: 'RLF' })
  }
  const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) })
  const save = (count: string) => fireEvent.click(ionButton(`${count} als bestanden speichern`)!)
  const saved = () => calls.checks.map((c) => c.itemId)

  it('opens from the category of such a check type only', async () => {
    setUp()
    render(<App initialPath={paths.category('platten')} />)
    fireEvent.click(await findIon(() => ionButton('Sammelprüfung')))
    expect(await screen.findByRole('heading', { name: 'Sammelprüfung' })).toBeInTheDocument()
    cleanup()
    renderAt(paths.category('masken'), 'check')
    await screen.findByText('Maske 01')
    expect(ionButton('Sammelprüfung')).toBeNull()
  })

  it('is only for those who may check the category', async () => {
    setUp('use')
    render(<App initialPath={paths.category('platten')} />)
    await screen.findByText('Platte 1')
    expect(ionButton('Sammelprüfung')).toBeNull()
    cleanup()
    render(<App initialPath={paths.bulkCheck('platten')} />)
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('lists the items by location, without retired ones, nothing ticked', async () => {
    await open()
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['LAST', 'RLF'])
    expect(within(screen.getByRole('region', { name: 'RLF' })).getAllByRole('checkbox')).toHaveLength(2)
    expect(within(screen.getByRole('region', { name: 'LAST' })).getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getAllByRole('checkbox').some((b) => (b as HTMLInputElement).checked)).toBe(false)
    expect(ionButton('Geräte auswählen')).toBeDisabled()
  })

  it('ticks a whole location at once and unticks it again', async () => {
    await open()
    const rlf = within(screen.getByRole('region', { name: 'RLF' }))
    fireEvent.click(rlf.getByRole('button', { name: 'Alle in RLF auswählen' }))
    expect([box('Platte 1'), box('Platte 2')].every((b) => (b as HTMLInputElement).checked)).toBe(true)
    expect(box('Platte 3')).not.toBeChecked()
    fireEvent.click(rlf.getByRole('button', { name: 'Alle in RLF abwählen' }))
    expect(box('Platte 1')).not.toBeChecked()
  })

  it('records one passed check per ticked item, leaving each where it is', async () => {
    await open()
    typeInto(screen.getByLabelText('Datum'), '2026-10-20')
    typeInto(screen.getByLabelText('Notiz'), 'Firma Test')
    fireEvent.click(screen.getByRole('button', { name: 'Alle in RLF auswählen' }))
    save('2 Geräte')
    await waitFor(() => expect(saved()).toEqual(['p1', 'p2']))
    expect(calls.checks[0].input).toEqual({ checkTypeId: 'hochdruck', date: '2026-10-20', result: 'passed', note: 'Firma Test' })
    expect(await screen.findByRole('heading', { name: 'Trägerplatten' })).toBeInTheDocument()
  })

  it('ticks scanned items one after the other, the camera stays on', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Code scannen' }))
    scanCode('P-1')
    scanCode('P-3')
    expect(box('Platte 1')).toBeChecked()
    expect(box('Platte 3')).toBeChecked()
    expect(scannerActive()).toBe(true)
    // A device of another category does not belong here.
    scanCode('M-001')
    expect(await screen.findByText('Nicht gefunden: M-001')).toBeInTheDocument()
  })

  it('narrows the list while typing and keeps what is ticked', async () => {
    await open()
    fireEvent.click(box('Platte 1'))
    const search = screen.getByLabelText('Gerät suchen')
    typeInto(search, 'platte 3')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    fireEvent.submit(search.closest('form')!)
    expect(search).toHaveValue('')
    expect(box('Platte 1')).toBeChecked()
    expect(box('Platte 3')).toBeChecked()
  })

  it('keeps only the unsaved ones ticked when saving stops halfway', async () => {
    await open()
    failing.checkFor.add('p2')
    for (const name of ['Platte 1', 'Platte 2']) fireEvent.click(box(name))
    save('2 Geräte')
    expect(await screen.findByText('Speichern fehlgeschlagen.')).toBeInTheDocument()
    expect(box('Platte 1')).not.toBeChecked()
    expect(box('Platte 2')).toBeChecked()
    failing.checkFor.clear()
    save('1 Gerät')
    await waitFor(() => expect(saved()).toEqual(['p1', 'p2']))
  })

  it('refuses a date in the future', async () => {
    await open()
    typeInto(screen.getByLabelText('Datum'), '2999-01-01')
    fireEvent.click(box('Platte 1'))
    save('1 Gerät')
    await waitFor(() => expect(screen.getByText(/Zukunft/)).toBeInTheDocument())
    expect(calls.checks).toEqual([])
  })
})

describe('searching in Bestand', () => {
  const open = async () => {
    renderAt(paths.materialStock, 'use')
    return await screen.findByLabelText('Gerät suchen')
  }
  const results = () => screen.queryByRole('region', { name: 'Suchergebnisse' })

  it('has a search bar above the locations instead of the Scannen pill', async () => {
    const input = await open()
    expect(screen.getByRole('tablist', { name: 'Ansicht' }).compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(input.compareDocumentPosition(screen.getByRole('region', { name: 'RLF' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.querySelector('.scan-action')).toBeNull()
  })

  it('shows the matching items in place of the locations while typing, and opens one', async () => {
    typeInto(await open(), 'maske 02')
    expect(within(results()!).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Maske 02'])
    expect(screen.queryByRole('region', { name: 'RLF' })).toBeNull()
    fireEvent.click(within(results()!).getByText('Maske 02'))
    expect(await screen.findByText('Fälligkeiten')).toBeInTheDocument()
  })

  it('brings the locations back when the text is cleared', async () => {
    const input = await open()
    typeInto(input, 'maske')
    typeInto(input, '')
    expect(results()).toBeNull()
    expect(screen.getByRole('region', { name: 'RLF' })).toBeInTheDocument()
  })

  it('says when nothing matches', async () => {
    typeInto(await open(), 'xyz')
    expect(screen.getByText('Nicht gefunden: xyz')).toBeInTheDocument()
  })

  it('starts the camera only on the barcode button and opens the scanned item', async () => {
    await open()
    expect(scannerStarted()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Code scannen' }))
    expect(scannerActive()).toBe(true)
    scanCode('M-002')
    expect(await screen.findByRole('heading', { name: 'Maske 02' })).toBeInTheDocument()
    expect(await screen.findByText('Fälligkeiten')).toBeInTheDocument()
  })

  it('stops the camera with the same button', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Code scannen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Kamera schließen' }))
    expect(screen.queryByTestId('scanner')).toBeNull()
    expect(scannerActive()).toBe(false)
  })

  it('reports an unknown code and stays', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Code scannen' }))
    scanCode('UNKNOWN-1')
    expect(await screen.findByText('Nicht gefunden: UNKNOWN-1')).toBeInTheDocument()
  })

  it('opens the item of a typed code with Enter', async () => {
    const input = await open()
    typeInto(input, 'M-002')
    fireEvent.submit(input.closest('form')!)
    expect(await screen.findByText('Fälligkeiten')).toBeInTheDocument()
  })
})

describe('moving an item from its page', () => {
  it('moves the item to another location after asking', async () => {
    renderAt(paths.item('m01'), 'use')
    fireEvent.click(await findIon(() => ionButton('Umlagern')))
    const target = await findIon(() => ionSelect('Nach'))
    expect([...target.querySelectorAll('option')].filter((o) => o.value).map((o) => o.textContent)).toEqual(['LAST', 'RLF'])
    choose(target, 'rlf')
    fireEvent.click(ionButton('Verschieben')!)
    expect(await screen.findByText('Maske 01 von AS-Werkstatt nach RLF verschieben?')).toBeInTheDocument()
    fireEvent.click(alertButton('Verschieben')!)
    await waitFor(() => expect(calls.moves).toEqual([{ itemId: 'm01', toLocationId: 'rlf' }]))
    expect(await screen.findByText('Standort: RLF')).toBeInTheDocument()
    fireEvent.click(ionSegmentButton('Verlauf')!)
    expect(await screen.findByText('Umgelagert: AS-Werkstatt → RLF')).toBeInTheDocument()
  })

  it('hides the other actions while a location is chosen, and brings them back on Abbrechen', async () => {
    renderAt(paths.item('m01'), 'check')
    fireEvent.click(await findIon(() => ionButton('Umlagern')))
    await findIon(() => ionSelect('Nach'))
    expect(ionButton('Prüfung erfassen')).toBeNull()
    fireEvent.click(ionButton('Abbrechen')!)
    expect(await findIon(() => ionButton('Prüfung erfassen'))).toBeInTheDocument()
    expect(ionSelect('Nach')).toBeNull()
  })

  it('is no longer under Einstellungen', async () => {
    renderAt(`${paths.item('m01')}?ansicht=einstellungen`, 'manage')
    await findIon(() => ionButton('Bearbeiten'))
    expect(ionButton('Umlagern')).toBeNull()
  })

  it('asks for a location before moving', async () => {
    renderAt(paths.item('m01'), 'use')
    fireEvent.click(await findIon(() => ionButton('Umlagern')))
    fireEvent.click(await findIon(() => ionButton('Verschieben')))
    expect(await screen.findByText('Bitte ausfüllen.')).toBeInTheDocument()
    expect(calls.moves).toEqual([])
  })

  it('is not offered when there is no other location', async () => {
    data.locations = data.locations.filter((l) => l.id === 'werkstatt')
    renderAt(paths.item('m01'), 'use')
    await screen.findByRole('heading', { name: 'Maske 01' })
    expect(ionButton('Umlagern')).toBeNull()
  })

  it('announces a failed move', async () => {
    failing.move = true
    renderAt(paths.item('m01'), 'use')
    fireEvent.click(await findIon(() => ionButton('Umlagern')))
    choose(await findIon(() => ionSelect('Nach')), 'rlf')
    fireEvent.click(ionButton('Verschieben')!)
    fireEvent.click(await findIon(() => alertButton('Verschieben')))
    expect(await screen.findByRole('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
  })

  it('is not offered for a retired item', async () => {
    renderAt(paths.item('m06'), 'manage')
    await screen.findByRole('heading', { name: 'Maske 06' })
    expect(ionButton('Umlagern')).toBeNull()
  })

  it('is not offered without a level in the category', async () => {
    signInAs('use', { lungenautomaten: 'use' })
    render(<App initialPath={paths.item('m01')} />)
    await screen.findByRole('heading', { name: 'Maske 01' })
    expect(ionButton('Umlagern')).toBeNull()
  })
})

describe('care steps', () => {
  const wash = { id: 'waschen', label: 'Zu waschen', done: 'Gewaschen' }
  const setUp = () => {
    data.categories = data.categories.map((c) =>
      c.id === 'masken'
        ? { ...c, careSteps: [{ id: 'waschen', kind: 'action', label: 'Zu waschen', done: 'Gewaschen' }, { id: 'trocknen', kind: 'wait', label: 'Trocknet', days: 1 }] }
        : c,
    )
    data.items = data.items.map((i) => {
      if (i.id === 'm03') return { ...i, dueState: 'care', care: wash }
      if (i.id === 'm04') return { ...i, dueState: 'waiting', care: { id: 'trocknen', label: 'Trocknet', until: '2026-10-30' } }
      if (i.id === 'l02') return { ...i, dueState: 'toCheck', dues: [{ kind: 'check', checkTypeId: 'la-jahr', label: 'Jahresprüfung', date: '2026-10-29', state: 'dueToday' }] }
      return i
    })
  }
  const group = async () => {
    const section = await screen.findByRole('region', { name: 'Fällige Geräte' })
    const header = within(section).getByText(/^Nach Verwendung/)
    return { section, list: header.closest('[data-slot="list"]') as HTMLElement, header }
  }
  const rowOf = (name: string) => ionItem(name) as HTMLElement

  it('lists items after a use first on Fällig, in their own group', async () => {
    setUp()
    renderAt(paths.materialDue, 'check')
    const { section, list, header } = await group()
    expect(header).toHaveTextContent('Nach Verwendung · 3')
    expect(within(section).getAllByText(/ · \d+$/)[0]).toBe(header)
    for (const name of ['Maske 03', 'Maske 04', 'LA 02']) expect(within(list).getByText(name)).toBeInTheDocument()
  })

  it('records an open action from its row after confirmation', async () => {
    setUp()
    renderAt(paths.materialDue, 'use')
    await group()
    fireEvent.click(within(rowOf('Maske 03')).getByRole('button', { name: 'Gewaschen' }))
    expect(await screen.findByText('Maske 03 als gewaschen erfassen?')).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Gewaschen')))
    await waitFor(() => expect(calls.care).toEqual([{ itemId: 'm03', stepId: 'waschen' }]))
  })

  it('shows a wait without a button and a ready item with Prüfen', async () => {
    setUp()
    renderAt(paths.materialDue, 'check')
    await group()
    const waiting = rowOf('Maske 04')
    expect(within(waiting).getByText('Trocknet bis 30.10.')).toBeInTheDocument()
    expect(within(waiting).queryByRole('button')).toBeNull()
    expect(within(rowOf('LA 02')).getByRole('button', { name: 'Prüfen' })).toBeInTheDocument()
    expect(within(rowOf('Maske 03')).queryByRole('button', { name: 'Prüfen' })).toBeNull()
  })

  it('counts open actions and ready items on the Fällig switch, not waits', async () => {
    setUp()
    renderAt(paths.materialTimeline, 'check')
    await screen.findByRole('heading', { name: 'Zeitplan' })
    // Maske 01 and 05 are overdue, Maske 02 is due today, Maske 03 needs washing and LA 02 its check.
    await waitFor(() => expect(ionSegmentButton('Fällig')).toHaveAttribute('data-count', '5'))
  })

  it('does not offer the open action on the item page', async () => {
    setUp()
    renderAt(paths.item('m03'), 'use')
    expect(await screen.findByText('Zu waschen')).toBeInTheDocument()
    expect(ionButton('Gewaschen')).toBeNull()
  })

  it('says when recording fails', async () => {
    setUp()
    failing.care = true
    renderAt(paths.materialDue, 'use')
    await group()
    fireEvent.click(within(rowOf('Maske 03')).getByRole('button', { name: 'Gewaschen' }))
    fireEvent.click(await findIon(() => alertButton('Gewaschen')))
    expect(await screen.findByRole('alert')).toHaveTextContent('Speichern fehlgeschlagen.')
  })

  it('records a use as washed by default, on the date of the use', async () => {
    setUp()
    renderAt(paths.recordUseFor('m01'), 'use')
    expect(selectedText(await findIon(() => ionSelect('Umfang')))).toBe('Verwendung + Gewaschen')
    typeInto(screen.getByLabelText('Datum'), '2026-10-20')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.care).toEqual([{ itemId: 'm01', stepId: 'waschen', date: '2026-10-20' }]))
    expect(calls.uses.map((u) => [u.itemId, u.input.date])).toEqual([['m01', '2026-10-20']])
  })

  it('records only the use when chosen, so the mask is left to wash', async () => {
    setUp()
    renderAt(paths.recordUseFor('m01'), 'use')
    choose(await findIon(() => ionSelect('Umfang')), 'useOnly')
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByRole('heading', { name: 'Bestand' })
    expect(calls.uses).toHaveLength(1)
    expect(calls.care).toEqual([])
  })

  it('does not ask in a category without a first action', async () => {
    setUp()
    renderAt(paths.recordUseFor('l02'), 'use')
    await findIon(() => ionSelect('Art'))
    expect(ionSelect('Umfang')).toBeNull()
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByRole('heading', { name: 'Bestand' })
    expect(calls.uses).toHaveLength(1)
    expect(calls.care).toEqual([])
  })

  it('does not record the use twice when only the washing failed', async () => {
    setUp()
    failing.care = true
    renderAt(paths.recordUseFor('m01'), 'use')
    fireEvent.click(await findIon(() => ionButton('Speichern')))
    expect(await screen.findByText('Speichern fehlgeschlagen.')).toBeInTheDocument()
    failing.care = false
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(calls.care).toHaveLength(1))
    expect(calls.uses).toHaveLength(1)
  })

  it('shows a wait on its end date in Zeitplan', async () => {
    setUp()
    renderAt(paths.materialTimeline, 'check')
    const october = await screen.findByRole('region', { name: /Oktober 2026/ })
    expect(within(october).getByText('Trocknet bis 30.10.')).toBeInTheDocument()
    expect(within(october).getByText('Trocknet · 2026-10-30')).toBeInTheDocument()
  })
})
