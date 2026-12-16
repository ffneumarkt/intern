// Static frontend content catalogs grouped by domain.
//
// CMS takeover: replace these static JSON imports (or merge CMS responses over them at startup) while keeping
// the `ContentCatalog` shape intact. Components and pages read all user-facing copy exclusively from here.
import admin from './de/admin.json'
import auth from './de/auth.json'
import legal from './de/legal.json'
import material from './de/material.json'
import notifications from './de/notifications.json'
import site from './de/site.json'
import transport from './de/transport.json'

export const content = {
  site,
  auth,
  material,
  notifications,
  transport,
  admin,
  legal,
} as const

export type ContentCatalog = typeof content

export { format } from './format'
export { RichText } from './RichText'
