import { Plus } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import { listMembers } from '../api/admin'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { ActionBar, BlockButton, NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

export default function MembersPage() {
  const { holds } = useSession()
  const resource = useResource(listMembers)
  const copy = content.admin.members
  return (
    <Page title={copy.title} back={paths.admin} onRefresh={resource.reload}>
      {!holds('members') ? (
        <NoAccess />
      ) : (
        <Loaded resource={resource}>
          {(members) => (
            <>
              <List>
                {members.map((m) => (
                  <Row key={m.id} to={paths.adminMember(m.id)} detail>
                    <RowLabel>
                      {m.name}
                      <p>{m.email}</p>
                    </RowLabel>
                    {m.deactivated && (
                      <span className="ui-pill" data-tone="muted" slot="end">
                        {copy.deactivatedPill}
                      </span>
                    )}
                  </Row>
                ))}
              </List>
              <ActionBar>
                <BlockButton routerLink={paths.adminMemberNew}>
                  <Plus aria-hidden="true" />
                  {copy.newButton}
                </BlockButton>
              </ActionBar>
            </>
          )}
        </Loaded>
      )}
    </Page>
  )
}
