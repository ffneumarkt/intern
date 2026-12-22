import { ClipboardCheck, Contact, FileText, Flame, FolderOpen, History, MapPin, Target, Users, Wrench, type LucideIcon } from 'lucide-react'
import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import Page from '../components/Page'
import { Hint, NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'

interface Entry {
  shown: boolean
  to: string
  icon: LucideIcon
  title: string
  subtitle: string
}

// Everything that is set up rather than used: one row per area the user holds, and the setup of the material for
// those who manage a category.
export default function AdminPage() {
  const { holds, canAnywhere } = useSession()
  const manages = canAnywhere('manage')
  const copy = content.admin.hub
  const areaNames = content.admin.areas
  const setup = content.material.manage
  const groups: { title: string; entries: Entry[] }[] = [
    {
      title: copy.groups.members,
      entries: [
        { shown: holds('members'), to: paths.adminMembers, icon: Users, title: areaNames.members, subtitle: copy.membersSubtitle },
        { shown: holds('audit'), to: paths.adminLog, icon: History, title: areaNames.audit, subtitle: copy.auditSubtitle },
      ],
    },
    {
      title: copy.groups.material,
      entries: [
        { shown: holds('categories'), to: paths.adminCategories, icon: FolderOpen, title: areaNames.categories, subtitle: copy.categoriesSubtitle },
        { shown: manages, to: paths.adminItems(), icon: Wrench, title: setup.itemsTitle, subtitle: copy.itemsSubtitle },
        { shown: manages, to: paths.adminCheckTypes(), icon: ClipboardCheck, title: setup.checkTypesTitle, subtitle: copy.checkTypesSubtitle },
        { shown: manages, to: paths.adminUseKinds, icon: Flame, title: setup.useKindsTitle, subtitle: copy.useKindsSubtitle },
        { shown: manages, to: paths.adminLocations, icon: MapPin, title: setup.locationsTitle, subtitle: copy.locationsSubtitle },
        { shown: manages, to: paths.adminGoals(), icon: Target, title: setup.goalsTitle, subtitle: copy.goalsSubtitle },
      ],
    },
    {
      title: copy.groups.documents,
      entries: [
        { shown: holds('transport'), to: paths.adminTransport, icon: FileText, title: areaNames.transport, subtitle: copy.transportSubtitle },
        { shown: holds('members'), to: paths.adminContact, icon: Contact, title: content.admin.contact.title, subtitle: copy.contactSubtitle },
      ],
    },
  ]
  const shown = groups.map((g) => ({ ...g, entries: g.entries.filter((e) => e.shown) })).filter((g) => g.entries.length > 0)
  return (
    <Page title={copy.title} back={paths.settings}>
      {shown.length === 0 && !holds('corrections') && <NoAccess />}
      {shown.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <List>
            <ListHeader>{group.title}</ListHeader>
            {group.entries.map(({ to, icon: Icon, title, subtitle }) => (
              <Row key={to} to={to} detail>
                <Icon aria-hidden="true" />
                <RowLabel>
                  {title}
                  <p>{subtitle}</p>
                </RowLabel>
              </Row>
            ))}
          </List>
        </section>
      ))}
      {holds('corrections') && <Hint>{copy.correctionsHint}</Hint>}
    </Page>
  )
}
