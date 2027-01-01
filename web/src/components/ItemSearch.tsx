import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { List } from '@/components/ui/list'
import { content, format } from '../content'
import { findByBarcode, findOne, searchItems } from '../material/items'
import { locationName } from '../material/locations'
import { paths } from '../routes'
import ItemRow from './ItemRow'
import type { MaterialData } from './MaterialViews'
import SearchBar from './SearchBar'

const copy = content.material.search

// Finds an item by typing its name or code, or by scanning the code with the camera. While there is text, the
// matches take the place of `children`; a scanned code, or a typed one with Enter, opens its item directly.
export default function ItemSearch({ data, children }: { data: MaterialData; children: ReactNode }) {
  const { categories, items, locations } = data
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const query = text.trim()
  const matches = searchItems(items, query, [])

  const scanned = (code: string) => {
    const item = findByBarcode(items, code)
    if (item) navigate(paths.item(item.id))
    else setText(code)
  }

  const submit = () => {
    const item = findOne(items, query)
    if (item) navigate(paths.item(item.id))
  }

  return (
    <>
      <SearchBar text={text} onText={setText} onSubmit={submit} onCode={scanned} />
      {!query && children}
      {query && matches.length === 0 && <p className="ui-empty">{format(copy.notFound, { text: query })}</p>}
      {matches.length > 0 && (
        <section aria-label={copy.resultsAria}>
          <List>
            {matches.map((i) => (
              <ItemRow key={i.id} item={i} categoryName={categories.find((c) => c.id === i.categoryId)?.name} locationName={locationName(locations, i.locationId)} />
            ))}
          </List>
        </section>
      )}
    </>
  )
}
