import { ScanBarcode, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { List } from '@/components/ui/list'
import { content, format } from '../content'
import { findByBarcode, searchItems } from '../material/items'
import { locationName } from '../material/locations'
import { paths } from '../routes'
import { Field } from './Field'
import ItemRow from './ItemRow'
import type { MaterialData } from './MaterialViews'
import Scanner from './Scanner'
import { AppButton, Card } from './ui'

const copy = content.material.search

// Finds an item by typing its name or code, or by scanning the code with the camera. While there is text, the
// matches take the place of `children`; a scanned code, or a typed one with Enter, opens its item directly.
export default function ItemSearch({ data, children }: { data: MaterialData; children: ReactNode }) {
  const { categories, items, locations } = data
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const [scanning, setScanning] = useState(false)
  const query = text.trim()
  const matches = searchItems(items, query, [])

  const scanned = (code: string) => {
    setScanning(false)
    const item = findByBarcode(items, code)
    if (item) navigate(paths.item(item.id))
    else setText(code)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const item = findByBarcode(items, query) ?? (matches.length === 1 ? matches[0] : undefined)
    if (item) navigate(paths.item(item.id))
  }

  return (
    <>
      <form role="search" onSubmit={submit}>
        <List>
          <Field
            label={copy.label}
            placeholderOnly
            clearable
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="search"
            value={text}
            onChange={setText}
            end={
              <AppButton fill="clear" className="-mr-2 w-11 px-0" aria-label={scanning ? copy.closeCamera : copy.scan} onClick={() => setScanning(!scanning)}>
                {scanning ? <X className="size-6" aria-hidden="true" /> : <ScanBarcode className="size-6" aria-hidden="true" />}
              </AppButton>
            }
          />
        </List>
      </form>
      {scanning && (
        <Card>
          <Scanner onCode={scanned} />
        </Card>
      )}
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
