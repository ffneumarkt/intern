import type { Item, OpenCare } from '../api/material'
import { content, format } from '../content'

// The due states of a date, plus the care states an item runs through between a use and its check.
export type DueState = 'overdue' | 'dueToday' | 'dueSoon' | 'ok' | 'care' | 'waiting' | 'toCheck'

type Tone = 'danger' | 'warn' | 'ok' | 'muted'

const copy = content.material.dueStates

const tones: Record<DueState, Tone> = {
  overdue: 'danger',
  dueToday: 'warn',
  dueSoon: 'warn',
  ok: 'ok',
  care: 'danger',
  waiting: 'warn',
  toCheck: 'danger',
}

// "2026-12-23" → "23.12."
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`

export const dueStateLabel = (state: DueState, care?: OpenCare): string => {
  if (state === 'care' && care) return care.label
  if (state === 'waiting' && care?.until) return format(copy.waitingUntil, { label: care.label, date: dayMonth(care.until) })
  return copy[state]
}

function Pill({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className="ui-pill" data-tone={tone} slot="end">
      {children}
    </span>
  )
}

export default function DueStateBadge({ state, care }: { state: DueState; care?: OpenCare }) {
  return <Pill tone={tones[state]}>{dueStateLabel(state, care)}</Pill>
}

// An item's state: grey once it is retired, whatever its dates say.
export function ItemStateBadge({ item }: { item: Item }) {
  if (item.status === 'retired') return <Pill tone="muted">{content.material.itemStatus.retired}</Pill>
  return <DueStateBadge state={item.dueState} care={item.care} />
}
