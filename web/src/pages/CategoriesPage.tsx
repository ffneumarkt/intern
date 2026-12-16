import { Plus } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import { listCategories } from '../api/material'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { ActionBar, BlockButton, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

export default function CategoriesPage() {
  const { holds } = useSession()
  const resource = useResource(listCategories)
  const copy = content.admin.categories
  return (
    <Page title={copy.title} back={paths.admin} onRefresh={resource.reload}>
      {!holds('categories') ? (
        <NoAccess />
      ) : (
        <Loaded resource={resource}>
          {(categories) => (
            <>
              <List>
                {categories.map((c) => (
                  <Row key={c.id} to={paths.adminCategory(c.id)} detail>
                    <RowLabel>
                      {c.name}
                      {c.maxServiceLifeYears && <p>{format(copy.serviceLifeSubtitle, { years: c.maxServiceLifeYears })}</p>}
                    </RowLabel>
                  </Row>
                ))}
              </List>
              <ActionBar>
                <BlockButton routerLink={paths.adminCategoryNew}>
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
