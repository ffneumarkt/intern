import { Plus } from 'lucide-react'
import { List, Row, RowLabel } from '@/components/ui/list'
import { listCategories, listCheckTypes, type CheckType } from '../api/material'
import Loaded from '../components/Loaded'
import ManagedCategory from '../components/ManagedCategory'
import Page from '../components/Page'
import { ActionBar, BlockButton } from '../components/ui'
import { content, format } from '../content'
import { paths } from '../routes'
import { useResource } from '../useResource'

const load = async () => {
  const [categories, checkTypes] = await Promise.all([listCategories(), listCheckTypes()])
  return { categories, checkTypes }
}

const copy = content.material.manage

// The check types of a category.
export default function AdminCheckTypesPage() {
  const resource = useResource(load)
  return (
    <Page title={copy.checkTypesTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ categories, checkTypes }) => (
          <ManagedCategory categories={categories}>
            {(categoryId) => <CheckTypeList categoryId={categoryId} checkTypes={checkTypes.filter((t) => t.categoryId === categoryId)} />}
          </ManagedCategory>
        )}
      </Loaded>
    </Page>
  )
}

function CheckTypeList({ categoryId, checkTypes }: { categoryId: string; checkTypes: CheckType[] }) {
  const describe = (t: CheckType) =>
    [
      t.isDefault && copy.defaultBadge,
      t.intervalMonths && format(copy.everyMonths, { months: t.intervalMonths }),
      t.afterUse && copy.afterUse,
      t.alsoSatisfies.length > 0 &&
        format(copy.alsoSatisfies, { names: t.alsoSatisfies.map((id) => checkTypes.find((c) => c.id === id)?.name).join(', ') }),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <>
      <List>
        {checkTypes.map((t) => (
          <Row key={t.id} to={paths.checkTypeEdit(t.id)} detail={false}>
            <RowLabel>
              {t.name}
              <p>{describe(t)}</p>
            </RowLabel>
          </Row>
        ))}
      </List>
      <ActionBar>
        <BlockButton routerLink={paths.checkTypeNew(categoryId)}>
          <Plus aria-hidden="true" />
          {copy.newCheckType}
        </BlockButton>
      </ActionBar>
    </>
  )
}
