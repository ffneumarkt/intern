import { content } from '../content'
import { pb } from './client'

// The person the Impressum names and how to reach them.
export interface Contact {
  name: string
  role: string
  email: string
  phone: string
}

const { name, role, email, phone } = content.site.responsible
// What the pages show until someone sets a contact in Verwaltung, and on a device that never loaded it.
export const builtInContact: Contact = { name, role, email, phone }

const storageKey = 'legal.contact'

const complete = (c: Partial<Contact> | null): Contact => ({
  name: c?.name || builtInContact.name,
  role: c?.role || builtInContact.role,
  email: c?.email || builtInContact.email,
  phone: c?.phone || builtInContact.phone,
})

// The contact that loaded last on this device: the legal pages must show one without a connection too.
export function rememberedContact(): Contact {
  try {
    return complete(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
  } catch {
    return builtInContact
  }
}

const fetchRecord = async () => {
  const { items } = await pb.collection('contact').getList(1, 1)
  if (!items[0]) throw new Error('contact has no record')
  return items[0]
}

export async function loadContact(): Promise<Contact> {
  const r = await fetchRecord()
  const contact = complete({ name: r.name, role: r.role, email: r.email, phone: r.phone })
  try {
    localStorage.setItem(storageKey, JSON.stringify(contact))
  } catch {
    // Not remembering is fine.
  }
  return contact
}

export async function updateContact(contact: Contact): Promise<void> {
  await pb.collection('contact').update((await fetchRecord()).id, contact)
}
