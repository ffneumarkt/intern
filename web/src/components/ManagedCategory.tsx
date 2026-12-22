import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { List } from '@/components/ui/list'
import type { Category } from '../api/material'
import { content } from '../content'
import { useSession } from '../session'
import { SelectField } from './Field'
import { NoAccess } from './ui'

// Picks one of the categories the user manages, for a setup list. The choice lives in the address, so coming back
// from an edit page lands on the same list.
export default function ManagedCategory({ categories, children }: { categories: Category[]; children(categoryId: string): ReactNode }) {
  const { can } = useSession()
  const [params, setParams] = useSearchParams()
  const manageable = categories.filter((c) => can(c.id, 'manage'))
  if (manageable.length === 0) return <NoAccess />
  const categoryId = (manageable.find((c) => c.id === params.get('kategorie')) ?? manageable[0]).id
  return (
    <>
      <List>
        <SelectField label={content.material.manage.categoryLabel} value={categoryId} onChange={(id) => setParams({ kategorie: id }, { replace: true })}>
          {manageable.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </List>
      {children(categoryId)}
    </>
  )
}
