import { loadContact, rememberedContact } from '../api/contact'
import { content } from '../content'
import { useResource } from '../useResource'

// The fire brigade and its address, as on ffneumarkt.at. Static; only the person is set in Verwaltung.
export const responsible = content.site.responsible

// Who is responsible. The legal pages must work offline and without a login, so they never wait: they show the
// contact this device loaded last, or the built-in one, until the server answers.
export function useResponsible() {
  const { data } = useResource(loadContact)
  return { ...responsible, ...(data ?? rememberedContact()) }
}

export const phoneLink = (phone: string) => `tel:${phone.replace(/\s/g, '')}`
