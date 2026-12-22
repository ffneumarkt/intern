import { useState } from 'react'
import { recordCare, type Item } from '../api/material'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'

// Records the open action step of an item, such as washing a mask, after a confirmation; `failed` says the
// last try did not save.
export function useRecordCare(onDone: () => void) {
  const { confirm } = useDialogs()
  const [failed, setFailed] = useState(false)
  const record = async (item: Item) => {
    const done = item.care?.done
    if (!item.care || !done) return
    const message = format(content.material.item.careConfirm, { name: item.name, done: done.toLocaleLowerCase('de') })
    if (!(await confirm({ message, confirmText: done }))) return
    setFailed(false)
    try {
      await recordCare(item.id, item.care.id)
      onDone()
    } catch {
      setFailed(true)
    }
  }
  return { record, failed }
}

// Whether the user may record the open action step of the item now.
export const canRecordCare = (item: Item, may: (categoryId: string, level: 'use') => boolean) =>
  item.status !== 'retired' && item.dueState === 'care' && Boolean(item.care?.done) && may(item.categoryId, 'use')
