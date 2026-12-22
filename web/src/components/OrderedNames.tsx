import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { InUseError, NameTakenError } from '../api/errors'
import { content, format } from '../content'
import { useBusy } from '../useBusy'
import { Field } from './Field'
import { requiredMessage, showFirstInvalid } from './required'
import { ActionBar, BlockButton, ErrorText, Hint } from './ui'
import { useDialogs } from './useDialogs'

const shared = content.material.manage
const common = content.site.common

interface Entry {
  id: string
  name: string
  position: number
  // Marked as the default, which cannot be deleted.
  isDefault?: boolean
}

interface Props {
  entries: Entry[]
  copy: typeof shared.locationForm
  api: {
    create(name: string): Promise<void>
    update(id: string, name: string): Promise<void>
    remove(id: string): Promise<void>
    saveOrder(ids: string[]): Promise<void>
  }
  onChange(): void
}

// A managed list of names whose order matters: tap one to rename or delete it, the arrows move it, the form below
// adds one. Each move saves the whole order.
export default function OrderedNames({ entries, copy, api, onChange }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  // The order just chosen, shown before it is saved; null shows the loaded one.
  const [order, setOrder] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { once } = useBusy()
  const editing = entries.find((e) => e.id === editingId)
  const rank = (e: Entry) => (order?.includes(e.id) ? order.indexOf(e.id) : entries.length + e.position)
  const sorted = [...entries].sort((a, b) => rank(a) - rank(b))

  const done = () => {
    setEditingId(null)
    onChange()
  }

  const swap = (a: number, b: number) =>
    once(async () => {
      const ids = sorted.map((e) => e.id)
      ;[ids[a], ids[b]] = [ids[b], ids[a]]
      setError(null)
      setOrder(ids)
      try {
        await api.saveOrder(ids)
      } catch {
        setOrder(order)
        setError(common.errors.saveFailed)
      }
    })

  return (
    <>
      <List>
        {sorted.map((e, index) => (
          <Row key={e.id} className="py-0 pr-2">
            <button type="button" className="min-h-[44px] min-w-0 flex-1 py-2 text-left" onClick={() => setEditingId(e.id)}>
              <RowLabel>
                {e.name}
                {e.isDefault && <p>{shared.defaultBadge}</p>}
              </RowLabel>
            </button>
            <MoveButton label={format(shared.moveUp, { name: e.name })} disabled={index === 0} onClick={() => swap(index, index - 1)}>
              <ArrowUp className="size-5" aria-hidden="true" />
            </MoveButton>
            <MoveButton label={format(shared.moveDown, { name: e.name })} disabled={index === sorted.length - 1} onClick={() => swap(index, index + 1)}>
              <ArrowDown className="size-5" aria-hidden="true" />
            </MoveButton>
          </Row>
        ))}
      </List>
      <Hint>{copy.orderHint}</Hint>
      <ErrorText role="alert">{error}</ErrorText>
      <NameForm key={editingId ?? 'new'} entry={editing} copy={copy} api={api} onDone={done} />
    </>
  )
}

function MoveButton({ label, ...props }: { label: string; disabled: boolean; onClick(): void; children: ReactNode }) {
  return <button type="button" aria-label={label} className="grid size-11 shrink-0 place-items-center text-primary disabled:text-placeholder" {...props} />
}

function NameForm({ entry, copy, api, onDone }: { entry?: Entry; onDone(): void } & Pick<Props, 'copy' | 'api'>) {
  const [name, setName] = useState(entry?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const { busy, once } = useBusy()
  const { confirm } = useDialogs()

  const save = async () => {
    if (!name.trim()) {
      setTried(true)
      showFirstInvalid()
      return
    }
    setError(null)
    try {
      if (entry) await api.update(entry.id, name.trim())
      else await api.create(name.trim())
      onDone()
    } catch (err) {
      setError(err instanceof NameTakenError ? copy.nameTaken : common.errors.saveFailed)
    }
  }

  const remove = async (target: Entry) => {
    if (!(await confirm({ message: format(common.dialogs.deleteConfirm, { name: target.name }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      await api.remove(target.id)
      onDone()
    } catch (err) {
      setError(err instanceof InUseError ? copy.inUseError : common.errors.deleteFailed)
    }
  }

  return (
    <>
      <List>
        <ListHeader>{entry ? copy.editHeader : copy.newHeader}</ListHeader>
        <Field label={copy.nameLabel} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
      </List>
      <ErrorText>{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={() => once(save)}>
          {!entry && <Plus aria-hidden="true" />}
          {entry ? common.actions.save : copy.createSubmit}
        </BlockButton>
        {entry && !entry.isDefault && (
          <BlockButton color="danger" fill="clear" onClick={() => remove(entry)}>
            {copy.deleteButton}
          </BlockButton>
        )}
      </ActionBar>
    </>
  )
}
