import { content } from '../content'
import { paths } from '../routes'

const backCopy = content.site.nav.back

const exact: Record<string, string> = {
  [paths.start]: backCopy.start,
  [paths.dueList]: backCopy.dueList,
  [paths.materialDue]: backCopy.materialDue,
  [paths.materialTimeline]: backCopy.materialTimeline,
  [paths.materialStock]: backCopy.materialStock,
  [paths.settings]: backCopy.settings,
  [paths.admin]: backCopy.admin,
  [paths.adminMembers]: backCopy.adminMembers,
  [paths.adminCategories]: backCopy.adminCategories,
  [paths.adminItems()]: backCopy.adminItems,
  [paths.adminCheckTypes()]: backCopy.adminCheckTypes,
  [paths.info]: backCopy.info,
}

// The text next to the back chevron, as in iOS: the title of the page it leads to. Unknown pages say „Zurück“.
export function backLabel(path: string): string {
  const pathname = path.split('?')[0]
  if (exact[pathname]) return exact[pathname]
  if (/^\/material\/geraete\/[^/]+$/.test(pathname)) return backCopy.item
  if (/^\/material\/kategorien\/[^/]+$/.test(pathname)) return backCopy.category
  if (/^\/material\/bestand\/[^/]+$/.test(pathname)) return backCopy.vehicle
  return backCopy.fallback
}
