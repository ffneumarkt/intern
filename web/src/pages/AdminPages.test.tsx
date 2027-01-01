import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Area } from '../api/auth'
import { paths } from '../routes'
import { adminState } from '../test/fakeAdmin'
import type { LogEntry } from '../api/admin'
import { contactState } from '../test/fakeContact'
import { signInAs, type Level } from '../test/fakeAuth'
import { data } from '../test/fakeMaterial'
import { transportState } from '../test/fakeTransport'
import { alertButton, choose, findIon, ionButton, ionItem, ionSelect, ionToggle, setToggle, typeInto } from '../test/ionic'

vi.mock('../api/admin', () => import('../test/fakeAdmin'))
vi.mock('../api/auth', () => import('../test/fakeAuth'))
vi.mock('../api/material', () => import('../test/fakeMaterial'))
vi.mock('../api/notifications', () => import('../test/fakeNotifications'))
vi.mock('../api/passkeys', () => import('../test/fakePasskeys'))
vi.mock('../api/push', () => import('../test/fakePush'))
vi.mock('../api/contact', () => import('../test/fakeContact'))
vi.mock('../api/transport', () => import('../test/fakeTransport'))

const allAreas: Area[] = ['members', 'categories', 'transport', 'corrections', 'audit']

function openAs(path: string, areas: Area[] = allAreas, level: Level = 'manage') {
  signInAs(level, undefined, areas)
  return render(<App initialPath={path} />)
}
const set = (label: string, value: string) => typeInto(screen.getByLabelText(label), value)

describe('entry to the admin area', () => {
  it('shows Verwaltung in Einstellungen only to someone with something to set up', async () => {
    openAs(paths.settings, [], 'check')
    await screen.findByText('Einstellungen', { selector: 'h1' })
    expect(ionItem('Verwaltung')).toBeNull()
    cleanup()
    openAs(paths.settings, ['transport'])
    expect(await findIon(() => ionItem('Verwaltung'))).toBeInTheDocument()
  })

  it('lists only the areas the user holds', async () => {
    openAs(paths.admin, ['categories'])
    await findIon(() => ionItem('Kategorien'))
    expect(ionItem('Mitglieder')).toBeNull()
    expect(ionItem('Beförderungspapier')).toBeNull()
  })

  it('refuses every admin page without its area', async () => {
    for (const path of [paths.admin, paths.adminMembers, paths.adminMemberNew, paths.adminMember('hans'), paths.adminCategories, paths.adminCategoryNew, paths.adminTransport, paths.adminLog, paths.adminContact, paths.correction('m01', 'use', 'use1')]) {
      openAs(path, [], 'check')
      expect(await screen.findByText('Keine Berechtigung.'), path).toBeInTheDocument()
      cleanup()
    }
    openAs(paths.adminMembers, ['categories'])
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })
})

describe('Protokoll', () => {
  const entry = (id: string, rest: Partial<LogEntry>): LogEntry => ({
    id, at: '2026-12-22 09:05:00.000Z', admin: 'Hans Huber', action: 'update', collection: 'users', target: 'Anna Aigner', fields: [], ...rest,
  })

  it('is closed to a members holder without the right', async () => {
    openAs(paths.admin, ['members'])
    await findIon(() => ionItem('Mitglieder'))
    expect(ionItem('Protokoll')).toBeNull()
    cleanup()
    openAs(paths.adminLog, ['members', 'categories', 'transport', 'corrections'])
    expect(await screen.findByText('Keine Berechtigung.')).toBeInTheDocument()
  })

  it('says in German who changed what, and loads older entries', async () => {
    adminState.log = [
      [
        entry('1', { fields: ['email', 'name'] }),
        entry('2', { collection: 'permissions', category: 'Atemschutzmasken', from: 'use', to: 'check', fields: ['level'] }),
        entry('3', { collection: 'admin_rights', action: 'create', area: 'audit' }),
        entry('4', { collection: 'permissions', action: 'delete', category: 'Atemschutzmasken', from: 'use' }),
        entry('5', { fields: ['deactivated'], to: 'deactivated' }),
        entry('7', { action: 'view' }),
      ],
      [entry('6', { collection: 'uses', target: 'Maske 01', fields: ['note'] })],
    ]
    openAs(paths.adminLog, ['audit'])
    await screen.findByText('Mitglied geändert')
    const rows = () => [...document.querySelectorAll('[data-slot="row"]')].map((r) => r.textContent)
    expect(rows()[0]).toBe('Mitglied geändertAnna Aigner: E-Mail, NameHans Huber · 22.12.2026, 10:05')
    expect(rows()[1]).toContain('Berechtigung Atemschutzmasken: Verwendung → PrüfungAnna AignerHans')
    expect(rows()[2]).toContain('Recht Protokoll vergeben')
    expect(rows()[3]).toContain('Berechtigung Atemschutzmasken: Verwendung → Keine')
    expect(rows()[4]).toContain('Mitglied deaktiviert')
    expect(rows()[5]).toContain('Mitglied: Details mit E-Mail angesehenAnna Aigner')
    fireEvent.click(ionButton('Ältere Einträge')!)
    expect(await screen.findByText('Verwendung geändert')).toBeInTheDocument()
    expect(rows()).toHaveLength(7)
    expect(ionButton('Ältere Einträge')).toBeNull()
  })
})

describe('Impressum in Verwaltung', () => {
  it('changes the contact and needs every field', async () => {
    openAs(paths.adminContact, ['members'])
    expect(await screen.findByLabelText('Name')).toHaveValue('Rainer Stroblmair')
    set('Name', '')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte ausfüllen.')).toBeInTheDocument()
    expect(contactState.saved).toEqual([])
    set('Name', 'Neue Leitung')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
    expect(contactState.saved).toEqual([expect.objectContaining({ name: 'Neue Leitung', role: 'Feuerwehrkommandant' })])
  })
})

describe('members', () => {
  it('lists the members without their email and a button for a new one', async () => {
    openAs(paths.adminMembers)
    await findIon(() => ionItem('Hans Huber'))
    expect(document.body).not.toHaveTextContent('@example.com')
    expect(adminState.calls.viewed).toEqual([])
    fireEvent.click(await findIon(() => ionButton('Neues Mitglied')))
    expect(await screen.findByLabelText('E-Mail')).toBeInTheDocument()
  })

  it('creates a member and shows the setup link once', async () => {
    openAs(paths.adminMemberNew)
    await screen.findByLabelText('Name')
    fireEvent.click(await findIon(() => ionButton('Mitglied anlegen')))
    await waitFor(() => expect(screen.getAllByText('Bitte ausfüllen.').length).toBeGreaterThan(0))
    expect(adminState.calls.created).toEqual([])
    set('Name', 'Neu Mitglied')
    set('E-Mail', 'neu@example.com')
    fireEvent.click(ionButton('Mitglied anlegen')!)
    const link = await screen.findByTestId('setup-link')
    expect(link.textContent).toBe(`${window.location.origin}/einrichtung#neuer-token`)
    expect(adminState.calls.created).toEqual([{ name: 'Neu Mitglied', email: 'neu@example.com' }])
    fireEvent.click(ionButton('Fertig')!)
    expect(await findIon(() => ionItem('Neu Mitglied'))).toBeInTheDocument()
  })

  it('shows what the member may do and changes it at once', async () => {
    openAs(paths.adminMember('anna'))
    const level = await findIon(() => ionSelect('Atemschutzmasken'))
    expect(level).toHaveValue('use')
    choose(level, 'check')
    await waitFor(() => expect(adminState.calls.levels).toEqual([{ userId: 'anna', categoryId: 'masken', level: 'check' }]))
    choose(ionSelect('Lungenautomaten')!, 'manage')
    await waitFor(() => expect(adminState.calls.levels).toHaveLength(2))
    choose(ionSelect('Lungenautomaten')!, 'none')
    await waitFor(() => expect(adminState.calls.levels[2]).toEqual({ userId: 'anna', categoryId: 'lungenautomaten', level: null }))
  })

  it('grants and revokes an admin area', async () => {
    openAs(paths.adminMember('anna'))
    const toggle = await findIon(() => ionToggle('Kategorien'))
    setToggle(toggle, true)
    await waitFor(() => expect(adminState.calls.granted).toEqual([{ userId: 'anna', area: 'categories' }]))
    setToggle(await findIon(() => ionToggle('Kategorien')), false)
    await waitFor(() => expect(adminState.calls.revoked).toHaveLength(1))
  })

  it('says why the last members holder cannot lose the right', async () => {
    openAs(paths.adminMember('hans'))
    const toggle = await findIon(() => ionToggle('Mitglieder'))
    adminState.refuse = true
    setToggle(toggle, false)
    expect(await screen.findByText('Nicht möglich: Der letzte Verwalter der Mitglieder muss bleiben.')).toBeInTheDocument()
  })

  it('issues a new setup link', async () => {
    openAs(paths.adminMember('anna'))
    fireEvent.click(await findIon(() => ionButton('Neuer Einrichtungslink')))
    expect((await screen.findByTestId('setup-link')).textContent).toContain('/einrichtung#neuer-token')
    expect(adminState.calls.links).toEqual(['anna'])
  })

  it('explains that a member with rights needs deactivating before a link', async () => {
    openAs(paths.adminMember('hans'))
    const button = await findIon(() => ionButton('Neuer Einrichtungslink'))
    adminState.refuse = true
    fireEvent.click(button)
    expect(await screen.findByText(/zuerst deaktivieren/)).toBeInTheDocument()
  })

  it('deactivates after confirmation', async () => {
    openAs(paths.adminMember('anna'))
    fireEvent.click(await findIon(() => ionButton('Deaktivieren')))
    expect(await screen.findByText(/Anna Aigner deaktivieren/)).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Deaktivieren')))
    await waitFor(() => expect(adminState.calls.patched).toEqual([{ id: 'anna', patch: { deactivated: true } }]))
  })

  it('loads the address once, however much is changed on the page', async () => {
    openAs(paths.adminMember('anna'))
    choose(await findIon(() => ionSelect('Atemschutzmasken')), 'check')
    await waitFor(() => expect(adminState.calls.levels).toHaveLength(1))
    set('E-Mail', 'neu@example.com')
    fireEvent.click(ionButton('Speichern')!)
    await screen.findByText('Gespeichert.')
    fireEvent.click(ionButton('Neuer Einrichtungslink')!)
    fireEvent.click(await findIon(() => ionButton('Fertig')))
    expect(await screen.findByLabelText('E-Mail')).toHaveValue('neu@example.com')
    expect(adminState.calls.viewed).toEqual(['anna'])
  })

  it('saves a changed name and email', async () => {
    openAs(paths.adminMember('anna'))
    await screen.findByLabelText('Name')
    set('Name', 'Anna Neu')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(adminState.calls.patched).toEqual([{ id: 'anna', patch: { name: 'Anna Neu', email: 'anna@example.com' } }]))
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
  })
})

describe('categories', () => {
  it('creates a category and lists it', async () => {
    openAs(paths.adminCategories)
    fireEvent.click(await findIon(() => ionButton('Neue Kategorie')))
    await screen.findByLabelText('Name')
    fireEvent.click(await findIon(() => ionButton('Kategorie anlegen')))
    await waitFor(() => expect(screen.getAllByText('Bitte ausfüllen.').length).toBeGreaterThan(0))
    set('Name', 'Schläuche')
    set('Höchste Lebensdauer in Jahren', '10')
    fireEvent.click(ionButton('Kategorie anlegen')!)
    expect(await findIon(() => ionItem('Schläuche'))).toHaveTextContent('Lebensdauer 10 Jahre')
    expect(adminState.calls.categories).toEqual([{ create: { name: 'Schläuche', maxServiceLifeYears: 10, dueSoonDays: 14, variants: [], careSteps: [] } }])
  })

  it('sets how many days before a due date the category says bald fällig', async () => {
    openAs(paths.adminCategory('masken'))
    const label = 'Bald fällig: Tage vorher'
    expect(await screen.findByLabelText(label)).toHaveValue(14)
    set(label, '30')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(adminState.calls.categories).toHaveLength(1))
    expect(adminState.calls.categories[0]).toMatchObject({ input: { dueSoonDays: 30 } })
  })

  it('renames a category', async () => {
    openAs(paths.adminCategory('masken'))
    expect(await screen.findByLabelText('Name')).toHaveValue('Atemschutzmasken')
    set('Name', 'Masken')
    fireEvent.click(ionButton('Speichern')!)
    expect(await findIon(() => ionItem('Masken'))).toBeInTheDocument()
  })

  it('lets the admin name the variants of a category', async () => {
    openAs(paths.adminCategory('lungenautomaten'))
    expect(await screen.findByLabelText('Name')).toHaveValue('Lungenautomaten')
    expect(screen.queryByLabelText('Ausführung 1')).toBeNull()
    fireEvent.click(ionButton('Ausführung hinzufügen')!)
    set('Ausführung 1', 'Größe S')
    fireEvent.click(ionButton('Ausführung hinzufügen')!)
    set('Ausführung 2', ' Größe M ')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() =>
      expect(adminState.calls.categories).toEqual([
        { update: 'lungenautomaten', input: { name: 'Lungenautomaten', maxServiceLifeYears: undefined, dueSoonDays: 14, variants: ['Größe S', 'Größe M'], careSteps: [] } },
      ]),
    )
  })

  it('refuses empty and duplicate variant names', async () => {
    openAs(paths.adminCategory('lungenautomaten'))
    await screen.findByLabelText('Name')
    fireEvent.click(ionButton('Ausführung hinzufügen')!)
    fireEvent.click(ionButton('Ausführung hinzufügen')!)
    set('Ausführung 2', 'Größe S')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Bitte ausfüllen.')).toBeInTheDocument()
    set('Ausführung 1', 'größe s')
    fireEvent.click(ionButton('Speichern')!)
    expect(await screen.findByText('Diese Ausführung gibt es schon.')).toBeInTheDocument()
    expect(adminState.calls.categories).toEqual([])
  })

  it('asks for destructive confirmation before removing a variant the category has', async () => {
    openAs(paths.adminCategory('masken'))
    expect(await screen.findByLabelText('Ausführung 1')).toHaveValue('5-Punkt')
    expect(screen.getByLabelText('Ausführung 2')).toHaveValue('2-Punkt')
    fireEvent.click(screen.getByRole('button', { name: 'Ausführung 2 entfernen' }))
    expect(screen.queryByLabelText('Ausführung 2')).toBeNull()
    fireEvent.click(ionButton('Speichern')!)

    expect(await screen.findByText(/2-Punkt.*Sollbestände/)).toBeInTheDocument()
    fireEvent.click(await findIon(() => alertButton('Abbrechen')))
    await waitFor(() => expect(screen.queryByText(/2-Punkt.*Sollbestände/)).not.toBeInTheDocument())
    expect(adminState.calls.categories).toEqual([])

    fireEvent.click(ionButton('Speichern')!)
    fireEvent.click(await findIon(() => alertButton('Entfernen')))
    await waitFor(() =>
      expect(adminState.calls.categories).toEqual([
        { update: 'masken', input: { name: 'Atemschutzmasken', maxServiceLifeYears: 15, dueSoonDays: 14, variants: ['5-Punkt'], careSteps: [] } },
      ]),
    )
  })

  it('explains that a category with devices cannot be deleted, and deletes an empty one', async () => {
    openAs(paths.adminCategory('masken'))
    fireEvent.click(await findIon(() => ionButton('Kategorie löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    expect(await screen.findByText('Kategorie hat noch Geräte und kann nicht gelöscht werden.')).toBeInTheDocument()
    cleanup()
    data.categories = [...data.categories, { id: 'leer', name: 'Leer' }]
    openAs(paths.adminCategory('leer'))
    fireEvent.click(await findIon(() => ionButton('Kategorie löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    await waitFor(() => expect(adminState.calls.deletedCategories).toEqual(['leer']))
  })
})

describe('care steps in the category form', () => {
  const maskSteps = [
    { id: 'waschen', kind: 'action' as const, label: 'Zu waschen', done: 'Gewaschen' },
    { id: 'trocknen', kind: 'wait' as const, label: 'Trocknet', days: 1 },
  ]
  const withSteps = () => {
    data.categories = data.categories.map((c) => (c.id === 'masken' ? { ...c, careSteps: maskSteps.map((s) => ({ ...s })) } : c))
  }
  const step = (n: number) => screen.getByRole('region', { name: `Schritt ${n}` })
  const saved = () => (adminState.calls.categories.at(-1) as { input: { careSteps: unknown[] } }).input.careSteps

  it('lists the steps in order under Nach Verwendung', async () => {
    withSteps()
    openAs(paths.adminCategory('masken'))
    expect(await screen.findByText('Nach Verwendung')).toBeInTheDocument()
    expect(within(step(1)).getByLabelText('Zustand')).toHaveValue('Zu waschen')
    expect(within(step(1)).getByLabelText('Erledigt-Text')).toHaveValue('Gewaschen')
    expect(within(step(2)).getByLabelText('Zustand')).toHaveValue('Trocknet')
    expect(within(step(2)).getByLabelText('Tage')).toHaveValue(1)
  })

  it('adds, reorders and removes steps and saves them with stable ids', async () => {
    withSteps()
    openAs(paths.adminCategory('masken'))
    await screen.findByText('Nach Verwendung')
    fireEvent.click(ionButton('Schritt hinzufügen')!)
    choose(within(step(3)).getByLabelText('Art'), 'wait')
    typeInto(within(step(3)).getByLabelText('Zustand'), 'Ruht')
    typeInto(within(step(3)).getByLabelText('Tage'), '2')
    fireEvent.click(within(step(3)).getByRole('button', { name: 'Nach oben' }))
    fireEvent.click(within(step(1)).getByRole('button', { name: 'Entfernen' }))
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(adminState.calls.categories).toHaveLength(1))
    const steps = saved() as { id: string }[]
    expect(steps.map((s) => ({ ...s, id: s.id === 'trocknen' ? 'trocknen' : 'new' }))).toEqual([
      { id: 'new', kind: 'wait', label: 'Ruht', days: 2 },
      { id: 'trocknen', kind: 'wait', label: 'Trocknet', days: 1 },
    ])
    expect(steps[0].id).not.toBe('')
  })

  it('moves a step down', async () => {
    withSteps()
    openAs(paths.adminCategory('masken'))
    await screen.findByText('Nach Verwendung')
    fireEvent.click(within(step(1)).getByRole('button', { name: 'Nach unten' }))
    expect(within(step(1)).getByLabelText('Zustand')).toHaveValue('Trocknet')
    expect(within(step(1)).queryByRole('button', { name: 'Nach oben' })).toBeNull()
    expect(within(step(2)).queryByRole('button', { name: 'Nach unten' })).toBeNull()
  })

  it('saves nothing while a step lacks a text or days', async () => {
    openAs(paths.adminCategory('lungenautomaten'))
    await screen.findByLabelText('Name')
    fireEvent.click(ionButton('Schritt hinzufügen')!)
    fireEvent.click(ionButton('Speichern')!)
    expect(await within(step(1)).findAllByText('Bitte ausfüllen.')).toHaveLength(2)
    typeInto(within(step(1)).getByLabelText('Zustand'), 'Zu reinigen')
    typeInto(within(step(1)).getByLabelText('Erledigt-Text'), 'Gereinigt')
    choose(within(step(1)).getByLabelText('Art'), 'wait')
    typeInto(within(step(1)).getByLabelText('Tage'), '0')
    fireEvent.click(ionButton('Speichern')!)
    expect(await within(step(1)).findByText('Bitte ausfüllen.')).toBeInTheDocument()
    expect(adminState.calls.categories).toEqual([])
  })
})

describe('Beförderungspapier settings', () => {
  it('saves a changed station name and the checklist', async () => {
    openAs(paths.adminTransport)
    expect(await screen.findByLabelText('Name der Station')).toHaveValue('FF Neumarkt')
    set('Name der Station', 'FF Neumarkt Mitte')
    set('Eine Zeile pro Punkt', 'Eins\n\nZwei')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(transportState.saved).toHaveLength(1))
    expect(transportState.saved[0].config.station.name).toBe('FF Neumarkt Mitte')
    expect(transportState.saved[0].checklist).toEqual(['Eins', 'Zwei'])
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
  })

  it('refuses an empty station name', async () => {
    openAs(paths.adminTransport)
    await screen.findByLabelText('Name der Station')
    set('Name der Station', '')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(screen.getAllByText('Bitte ausfüllen.').length).toBeGreaterThan(0))
    expect(transportState.saved).toEqual([])
  })

  it('has no abfüllstation when its name is empty', async () => {
    openAs(paths.adminTransport)
    await screen.findByLabelText('Name der Abfüllstation')
    set('Name der Abfüllstation', '')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(transportState.saved).toHaveLength(1))
    expect(transportState.saved[0].config.fillingStation).toBeNull()
  })
})

describe('corrections', () => {
  it('opens a history entry for a holder and corrects a use', async () => {
    openAs(`${paths.item('m01')}?ansicht=verlauf`)
    fireEvent.click(await findIon(() => ionItem('Einsatz')))
    expect(await screen.findByLabelText('Erfasst von')).toHaveValue('Stationsrechner')
    set('Notiz', 'Brand Mehrfamilienhaus')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() =>
      expect(adminState.calls.usePatches).toEqual([
        { id: 'use1', patch: { date: '2026-10-21', kind: 'operation', recordedByName: 'Stationsrechner', note: 'Brand Mehrfamilienhaus' } },
      ]),
    )
    expect(await screen.findByRole('heading', { name: 'Maske 01' })).toBeInTheDocument()
    // Back where the entry was opened: the history, not Übersicht.
    expect(await findIon(() => ionItem('Einsatz'))).toBeInTheDocument()
  })

  it('corrects a check result', async () => {
    openAs(paths.correction('m01', 'check', 'check1'))
    const result = await findIon(() => ionSelect('Ergebnis'))
    expect(result).toHaveValue('passed')
    choose(result, 'defect')
    fireEvent.click(ionButton('Speichern')!)
    await waitFor(() => expect(adminState.calls.checkPatches).toEqual([{ id: 'check1', patch: { date: '2025-11-03', result: 'defect', note: '' } }]))
  })

  it('shows the readings of a check', async () => {
    data.history = data.history.map((h) =>
      h.id === 'check1' ? { ...h, check: { ...h.check!, readings: { start: -10, end: -9.2, opening: 5.1 } } } : h,
    )
    openAs(paths.correction('m01', 'check', 'check1'))
    const readings = await screen.findByRole('region', { name: 'Messwerte' })
    for (const [label, value] of [
      ['Startdruck', '-10 mbar'],
      ['Enddruck', '-9,2 mbar'],
      ['Verlust', '0,8 mbar'],
      ['Öffnungsdruck', '5,1 mbar'],
    ]) expect(within(readings).getByText(label).closest('[data-slot="row"]')).toHaveTextContent(value)
  })

  it('shows the readings of a Lungenautomat', async () => {
    data.history = data.history.map((h) =>
      h.id === 'check1' ? { ...h, check: { ...h.check!, regulator: { lowEnd: 7.1, mediumEnd: 3, staticStart: 2.5, staticEnd: 2.4 } } } : h,
    )
    openAs(paths.correction('m01', 'check', 'check1'))
    const readings = await screen.findByRole('region', { name: 'Messwerte' })
    for (const [label, value] of [
      ['Druck nach 60 s', '7,1 mbar'],
      ['Niederdruck nach 60 s', '3 mbar'],
      ['Überdruck', '2,5 mbar'],
      ['Überdruck nach 15 s', '2,4 mbar'],
    ]) {
      expect(within(readings).getByText(label).closest('[data-slot="row"]')).toHaveTextContent(value)
    }
  })

  it('shows no readings for a check without them', async () => {
    openAs(paths.correction('m01', 'check', 'check1'))
    await findIon(() => ionSelect('Ergebnis'))
    expect(screen.queryByText('Messwerte')).toBeNull()
  })

  it('deletes an entry after confirmation', async () => {
    openAs(paths.correction('m01', 'use', 'use1'))
    fireEvent.click(await findIon(() => ionButton('Eintrag löschen')))
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    await waitFor(() => expect(adminState.calls.deletedUses).toEqual(['use1']))
  })

  it('explains why a check that decides the status cannot be deleted', async () => {
    openAs(paths.correction('m01', 'check', 'check1'))
    const remove = await findIon(() => ionButton('Eintrag löschen'))
    adminState.refuse = true
    fireEvent.click(remove)
    fireEvent.click(await findIon(() => alertButton('Löschen')))
    expect(await screen.findByText(/bestimmt den Status des Geräts/)).toBeInTheDocument()
  })

  it('lists earlier corrections below the history', async () => {
    adminState.corrections = [{ id: 'c1', adminName: 'Hans Huber', date: '2026-11-20', action: 'edit', collection: 'uses' }]
    openAs(`${paths.item('m01')}?ansicht=verlauf`)
    expect(await findIon(() => ionItem('Korrigiert von Hans Huber'))).toHaveTextContent('Eintrag geändert')
  })

  it('does not turn history rows into links for someone without the right', async () => {
    openAs(`${paths.item('m01')}?ansicht=verlauf`, [])
    const row = await findIon(() => ionItem('Einsatz'))
    expect(row.getAttribute('href')).toBeNull()
    expect(ionItem('Korrigiert von')).toBeNull()
  })
})
