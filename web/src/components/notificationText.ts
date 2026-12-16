import { content, format } from '../content'

// Pure helpers for the notification settings: the reminder chips and the summary lines.

// The longest lead time a reminder can have; the same limit as `maxTimingDays` in the backend hook.
export const maxLeadDays = 90

const copy = content.notifications

// Days before the due date; 0 is the day itself.
export const dayChips: { days: number; label: string }[] = [
  { days: 30, label: '30' },
  { days: 14, label: '14' },
  { days: 7, label: '7' },
  { days: 3, label: '3' },
  { days: 1, label: '1' },
  { days: 0, label: copy.onTheDay },
]

// Adds or removes one day. Values outside the chips (set in the admin UI) stay.
export function toggleDay(timings: number[], days: number): number[] {
  const next = timings.includes(days) ? timings.filter((d) => d !== days) : [...timings, days]
  return next.sort((a, b) => b - a)
}

export function summarize(timings: number[], weeklyOverdue: boolean): string {
  const before = timings.filter((d) => d > 0).sort((a, b) => b - a)
  const parts: string[] = []
  if (before.length > 0) {
    const unit = before.length === 1 && before[0] === 1 ? copy.daySingular : copy.dayPlural
    parts.push(format(copy.beforeSuffix, { days: before.join(', '), unit }))
  }
  if (timings.includes(0)) parts.push(copy.onTheDay)
  if (weeklyOverdue) parts.push(copy.weekly)
  return parts.length > 0 ? parts.join(' · ') : copy.none
}

export function quietSummary(quiet: { from: string; until: string }): string {
  return quiet.from && quiet.until ? format(copy.quietRange, { from: quiet.from, until: quiet.until }) : copy.off
}
