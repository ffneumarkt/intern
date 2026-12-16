import { content } from '../content'

// Who is responsible, as on ffneumarkt.at (ffneumarkt-web: content/settings and the Impressum page).
// Static on purpose: the legal pages must work offline and without a login.
export const responsible = content.site.responsible

export const phoneLink = (phone: string) => `tel:${phone.replace(/\s/g, '')}`
