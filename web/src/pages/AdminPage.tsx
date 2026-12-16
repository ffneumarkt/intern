import { FileText, FolderOpen, Users } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import Page from '../components/Page'
import { Hint, NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'

// What an admin may do, one row per area the user holds.
export default function AdminPage() {
  const { areas, holds } = useSession()
  const copy = content.admin.hub
  const areaNames = content.admin.areas
  return (
    <Page title={copy.title} back={paths.settings}>
      {areas.length === 0 ? (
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
