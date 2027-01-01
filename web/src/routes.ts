const inCategory = (categoryId?: string) => (categoryId ? `?kategorie=${categoryId}` : '')

export const paths = {
  start: '/',
  login: '/login',
  // Opened with the setup link; the token is in the fragment (#token), which never reaches a server.
  setup: '/einrichtung',
  transportDocument: '/befoerderungspapier',
  // The start of the material tool: it opens the view that fits the user (MaterialStart).
  dueList: '/material',
  materialDue: '/material/faellig',
  materialTimeline: '/material/zeitplan',
  materialStock: '/material/bestand',
  vehicleStock: (id = ':locationId') => `/material/bestand/${id}`,
  vehicleStockFromStart: (id: string) => `/material/bestand/${id}?von=start`,
  dueListOf: (ids: string[]) => `/material/faellig?geraete=${ids.join(',')}`,
  category: (id = ':categoryId') => `/material/kategorien/${id}`,
  categoryStock: (id = ':categoryId') => `/material/kategorien/${id}?ansicht=bestand`,
  bulkCheck: (id = ':categoryId') => `/material/kategorien/${id}/sammelpruefung`,
  item: (id = ':itemId') => `/material/geraete/${id}`,
  itemHistory: (id: string) => `/material/geraete/${id}?ansicht=verlauf`,
  recordUse: '/material/verwendung',
  recordUseFor: (itemId: string) => `/material/verwendung?geraet=${itemId}`,
  recordCheck: (id = ':itemId') => `/material/geraete/${id}/pruefung`,
  // Opened from a row of the due list: back and saving lead to the list, not to the item page.
  recordCheckFromList: (id: string) => `/material/geraete/${id}/pruefung?von=liste`,
  // Where the setup of the material used to be; it leads to its pages in Verwaltung.
  oldManage: '/material/verwalten',
  itemEdit: (id = ':itemId') => `/material/geraete/${id}/bearbeiten`,
  settings: '/einstellungen',
  admin: '/verwaltung',
  adminMembers: '/verwaltung/mitglieder',
  adminMemberNew: '/verwaltung/mitglieder/neu',
  adminMember: (id = ':memberId') => `/verwaltung/mitglied/${id}`,
  adminLog: '/verwaltung/protokoll',
  adminCategories: '/verwaltung/kategorien',
  adminCategoryNew: '/verwaltung/kategorien/neu',
  adminCategory: (id = ':categoryId') => `/verwaltung/kategorie/${id}`,
  // The setup of the material, for those who manage a category. The lists open with the category in the address; the
  // pages for a new entry are the edit pages without an id.
  adminItems: (categoryId?: string) => `/verwaltung/geraete${inCategory(categoryId)}`,
  itemNew: (categoryId?: string) => `/verwaltung/geraete/neu${inCategory(categoryId)}`,
  adminCheckTypes: (categoryId?: string) => `/verwaltung/pruefarten${inCategory(categoryId)}`,
  checkTypeNew: (categoryId?: string) => `/verwaltung/pruefarten/neu${inCategory(categoryId)}`,
  checkTypeEdit: (id = ':checkTypeId') => `/verwaltung/pruefart/${id}`,
  adminUseKinds: '/verwaltung/verwendungsarten',
  adminLocations: '/verwaltung/standorte',
  adminGoals: (categoryId?: string) => `/verwaltung/sollbestand${inCategory(categoryId)}`,
  adminTransport: '/verwaltung/befoerderungspapier',
  adminContact: '/verwaltung/impressum',
  // Correct or delete one use or check of an item (kind: 'use' | 'check').
  correction: (itemId = ':itemId', kind = ':kind', recordId = ':recordId') => `/material/geraete/${itemId}/korrektur/${kind}/${recordId}`,
  info: '/info',
  imprint: '/info/impressum',
  privacy: '/info/datenschutz',
}

// Everything under the material tool and the settings need a login.
export const requiresLogin = (pathname: string) =>
  pathname === paths.dueList || pathname.startsWith(`${paths.dueList}/`) || pathname === paths.settings || pathname === paths.admin || pathname.startsWith(`${paths.admin}/`)
