import { useState } from 'react'
import { List, ListHeader } from '@/components/ui/list'
import { listCategories, listLocations, listStockGoals, saveStockGoals, type Location, type StockGoal } from '../api/material'
import { Field } from '../components/Field'
import Loaded from '../components/Loaded'
import ManagedCategory from '../components/ManagedCategory'
import Page from '../components/Page'
import { ActionBar, BlockButton, ErrorText, Hint } from '../components/ui'
import { content, format } from '../content'
import { variantLabel } from '../material/variants'
import { paths } from '../routes'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const load = async () => {
  const [categories, locations, goals] = await Promise.all([listCategories(), listLocations(), listStockGoals()])
  return { categories, locations: locations.sort((a, b) => a.position - b.position), goals }
}

const copy = content.material.manage
const common = content.site.common

// How many devices of each Ausführung belong in each location.
export default function AdminGoalsPage() {
  const resource = useResource(load)
  return (
    <Page title={copy.goalsTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ categories, locations, goals }) => (
          <ManagedCategory categories={categories}>
            {(categoryId) => {
              const variants = categories.find((c) => c.id === categoryId)?.variants ?? []
              if (variants.length === 0) return <Hint>{copy.goalsNoVariants}</Hint>
              return (
                <GoalsForm
                  key={categoryId}
                  categoryId={categoryId}
                  variants={variants}
                  locations={locations}
                  goals={goals.filter((g) => g.categoryId === categoryId)}
                  onSaved={resource.reload}
                />
              )
            }}
          </ManagedCategory>
        )}
      </Loaded>
    </Page>
  )
}

interface FormProps {
  categoryId: string
  variants: string[]
  locations: Location[]
  goals: StockGoal[]
  onSaved(): void
}

const goalKey = (locationId: string, variant: string) => `${locationId}\u0000${variant}`

function GoalsForm({ categoryId, variants, locations, goals, onSaved }: FormProps) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(goals.filter((g) => g.target > 0).map((g) => [goalKey(g.locationId, g.variant), String(g.target)])),
  )
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const change = (key: string, value: string) => {
    setSaved(false)
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  const save = () =>
    once(async () => {
      setError(null)
      setSaved(false)
      // An empty field or 0 means no target.
      const next = locations
        .flatMap((l) =>
          variants.map((variant) => ({ locationId: l.id, variant, target: Math.floor(Number(draft[goalKey(l.id, variant)]) || 0) })),
        )
        .filter((g) => g.target > 0)
      try {
        await saveStockGoals(categoryId, next)
        setSaved(true)
        onSaved()
      } catch {
        setError(common.errors.saveFailed)
      }
    })

  return (
    <>
      {locations.map((l) => (
        <section key={l.id} aria-label={l.name}>
          <List>
            <ListHeader>{l.name}</ListHeader>
            {variants.map((variant) => (
              <Field
                key={variant}
                label={format(copy.goalLabel, { variant: variantLabel(variant) })}
                type="number"
                inputMode="numeric"
                value={draft[goalKey(l.id, variant)] ?? ''}
                onChange={(value) => change(goalKey(l.id, variant), value)}
              />
            ))}
          </List>
        </section>
      ))}
      {saved && <Hint>{common.status.saved}</Hint>}
      <ErrorText role="alert">{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={save}>
          {common.actions.save}
        </BlockButton>
      </ActionBar>
    </>
  )
}
