import { beforeEach, describe, expect, it, vi } from 'vitest'
import { builtInContact, loadContact, rememberedContact } from './contact'

const answer = (record: object) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ page: 1, perPage: 1, totalItems: 1, totalPages: 1, items: [record] }), { status: 200 })))

describe('contact of the Impressum', () => {
  beforeEach(() => localStorage.clear())

  it('keeps what the server says for the next visit without a connection', async () => {
    const contact = { name: 'Neue Leitung', role: 'Feuerwehrkommandantin', email: 'neu@example.com', phone: '+43 1 234' }
    answer({ id: 'c', ...contact })
    expect(await loadContact()).toEqual(contact)
    expect(rememberedContact()).toEqual(contact)
  })

  it('uses the built-in value of a field nobody has set, and all of them before the first load', async () => {
    expect(rememberedContact()).toEqual(builtInContact)
    answer({ id: 'c', name: 'Neue Leitung', role: '', email: '', phone: '' })
    expect(await loadContact()).toEqual({ ...builtInContact, name: 'Neue Leitung' })
  })
})
