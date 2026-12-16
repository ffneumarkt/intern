import { Chip } from '@/components/ui/chip'
import type { Location } from '../api/material'
import { content } from '../content'

// Chips to show only the items that are currently in one location ("the masks that are in RLF").
export default function LocationFilter({ locations, value, onChange }: { locations: Location[]; value: string | null; onChange(id: string | null): void }) {
  if (locations.length === 0) return null
  return (
    <div className="ui-chips" role="group" aria-label={content.material.locationFilter.ariaLabel}>
      <Chip outline={value !== null} onClick={() => onChange(null)}>
        {content.site.common.actions.all}
      </Chip>
      {locations.map((l) => (
        <Chip key={l.id} outline={value !== l.id} onClick={() => onChange(l.id)}>
          {l.name}
        </Chip>
      ))}
    </div>
  )
}
