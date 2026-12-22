// Stand-in for api/contact. Tests change `contactState`; setup.ts resets it.
import { content } from '../content'
import type { Contact } from '../api/contact'

export type { Contact }

const { name, role, email, phone } = content.site.responsible
export const builtInContact: Contact = { name, role, email, phone }

const fresh = () => ({ contact: { ...builtInContact }, failing: false, saved: [] as Contact[] })

export let contactState = fresh()

export function resetContact() {
  contactState = fresh()
}

export const rememberedContact = () => builtInContact

export async function loadContact(): Promise<Contact> {
  if (contactState.failing) throw new TypeError('Failed to fetch')
  return contactState.contact
}

export async function updateContact(contact: Contact): Promise<void> {
  if (contactState.failing) throw new TypeError('Failed to fetch')
  contactState.saved.push(contact)
  contactState.contact = contact
}
