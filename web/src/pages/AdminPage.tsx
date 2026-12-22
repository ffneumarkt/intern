import { ClipboardCheck, FileText, FolderOpen, MapPin, Target, Users, Wrench } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import Page from '../components/Page'
import { Hint, NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'

// Everything that is set up rather than used: one row per area the user holds, and the setup of the material for
// those who manage a category.
export default function AdminPage() {
  const { areas, holds, canAnywhere } = useSession()
  const manages = canAnywhere('manage')
  const copy = content.admin.hub
  const areaNames = content.admin.areas
  const setup = content.material.manage
  return (
    <Page title={copy.title} back={paths.settings}>
      {areas.length === 0 && !manages ? (
        <NoAccess />
      ) : (
        <List>
          {holds('members') && (
            <Row to={paths.adminMembers} detail>
              <Users aria-hidden="true" />
              <RowLabel>
                {areaNames.members}
                <p>{copy.membersSubtitle}</p>
              </RowLabel>
            </Row>
          )}
          {holds('categories') && (
            <Row to={paths.adminCategories} detail>
              <FolderOpen aria-hidden="true" />
              <RowLabel>
                {areaNames.categories}
                <p>{copy.categoriesSubtitle}</p>
              </RowLabel>
            </Row>
          )}
          {manages && (
            <>
              <Row to={paths.adminItems()} detail>
                <Wrench aria-hidden="true" />
                <RowLabel>
                  {setup.itemsTitle}
                  <p>{copy.itemsSubtitle}</p>
                </RowLabel>
              </Row>
              <Row to={paths.adminCheckTypes()} detail>
                <ClipboardCheck aria-hidden="true" />
                <RowLabel>
                  {setup.checkTypesTitle}
                  <p>{copy.checkTypesSubtitle}</p>
                </RowLabel>
              </Row>
              <Row to={paths.adminLocations} detail>
                <MapPin aria-hidden="true" />
                <RowLabel>
                  {setup.locationsTitle}
                  <p>{copy.locationsSubtitle}</p>
                </RowLabel>
              </Row>
              <Row to={paths.adminGoals()} detail>
                <Target aria-hidden="true" />
                <RowLabel>
                  {setup.goalsTitle}
                  <p>{copy.goalsSubtitle}</p>
                </RowLabel>
              </Row>
            </>
          )}
          {holds('transport') && (
            <Row to={paths.adminTransport} detail>
              <FileText aria-hidden="true" />
              <RowLabel>
                {areaNames.transport}
                <p>{copy.transportSubtitle}</p>
              </RowLabel>
            </Row>
          )}
        </List>
      )}
      {holds('corrections') && <Hint>{copy.correctionsHint}</Hint>}
    </Page>
  )
}
