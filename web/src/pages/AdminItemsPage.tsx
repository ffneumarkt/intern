import { Plus } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import { listCategories, listItems, type Item } from '../api/material'
import Loaded from '../components/Loaded'
import ManagedCategory from '../components/ManagedCategory'
import Page from '../components/Page'
import { ActionBar, BlockButton } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useResource } from '../useResource'

const load = async () => {
  const [categories, items] = await Promise.all([listCategories(), listItems()])
  return { categories, items }
}

const copy = content.material.manage

// The devices of a category, to add one or to correct its data.
export default function AdminItemsPage() {
  const resource = useResource(load)
  return (
    <Page title={copy.itemsTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ categories, items }) => (
          <ManagedCategory categories={categories}>
            {(categoryId) => <ItemList categoryId={categoryId} items={items.filter((i) => i.categoryId === categoryId)} />}
          </ManagedCategory>
        )}
      </Loaded>
    </Page>
  )
}

// A list; a click opens the edit page, the button the page for a new entry.
function ItemList({ categoryId, items }: { categoryId: string; items: Item[] }) {
  return (
    <>
      <List>
        {items.map((i) => (
          <Row key={i.id} to={paths.itemEdit(i.id)}>
            <RowLabel>{i.name}</RowLabel>
          </Row>
        ))}
      </List>
      <ActionBar>
        <BlockButton routerLink={paths.itemNew(categoryId)}>
          <Plus aria-hidden="true" />
          {copy.newItem}
        </BlockButton>
      </ActionBar>
    </>
  )
}
