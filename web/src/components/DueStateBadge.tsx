import { content } from '../content'

export type DueState = 'overdue' | 'dueToday' | 'dueSoon' | 'ok'

const states: Record<DueState, { label: string; tone: 'danger' | 'warn' | 'ok' }> = {
  overdue: { label: content.material.dueStates.overdue, tone: 'danger' },
  dueToday: { label: content.material.dueStates.dueToday, tone: 'warn' },
  dueSoon: { label: content.material.dueStates.dueSoon, tone: 'warn' },
  ok: { label: content.material.dueStates.ok, tone: 'ok' },
}

export default function DueStateBadge({ state }: { state: DueState }) {
  const { label, tone } = states[state]
  return (
    <span className="ui-pill" data-tone={tone} slot="end">
      {label}
    </span>
  )
}
