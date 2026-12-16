import { content } from '../content'

// Classic 12-tick iOS activity indicator (UIActivityIndicatorView).
const ticks = Array.from({ length: 12 }, (_, i) => i)

export function Spinner({
  spinning = true,
  progress = 1,
  label = content.site.common.status.loading,
  className,
}: {
  spinning?: boolean
  // 0..1 while pulling to refresh: reveals ticks progressively before spinning.
  progress?: number
  label?: string
  className?: string
}) {
  const shown = spinning ? 12 : Math.max(0, Math.min(12, Math.round(progress * 12)))
  return (
    <span
      className={className ? `ui-spinner ${className}` : 'ui-spinner'}
      data-spinning={spinning ? 'true' : 'false'}
      role={spinning ? 'status' : undefined}
      aria-label={spinning ? label : undefined}
      aria-hidden={spinning ? undefined : 'true'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ticks.map((i) => (
          <line
            key={i}
            x1="12"
            y1="2.5"
            x2="12"
            y2="6.5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            transform={`rotate(${i * 30} 12 12)`}
            style={{ opacity: i < shown ? (spinning ? 0.2 + ((i + 1) / 12) * 0.8 : 0.85) : 0 }}
          />
        ))}
      </svg>
    </span>
  )
}
