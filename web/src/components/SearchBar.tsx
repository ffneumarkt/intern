import { ScanBarcode, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { List } from '@/components/ui/list'
import { content } from '../content'
import { Field } from './Field'
import Scanner from './Scanner'
import { AppButton, Card } from './ui'

const copy = content.material.search

// The field to find an item by name or code, with a button that scans the code with the camera instead. The camera
// closes after a code, unless `keepScanning` is set to take several in a row.
export default function SearchBar({ text, onText, onSubmit, onCode, keepScanning }: { text: string; onText(text: string): void; onSubmit(): void; onCode(code: string): void; keepScanning?: boolean }) {
  const [scanning, setScanning] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit()
  }

  const scanned = (code: string) => {
    if (!keepScanning) setScanning(false)
    onCode(code)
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
            onChange={onText}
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
    </>
  )
}
