import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Category, Item, Location, StockGoal } from '../api/material'
import StockChart from './StockChart'

const category: Category = {
  id: 'masken',
  name: 'Atemschutzmasken',
  variants: ['5-Punkt', '2-Punkt'],
}

const locations: Location[] = [
  { id: 'werkstatt', name: 'AS-Werkstatt', isDefault: true },
  { id: 'rlf', name: 'RLF', isDefault: false },
  { id: 'last', name: 'LAST', isDefault: false },
]

const mask = (id: string, locationId: string, variant: string, status: Item['status'] = 'active'): Item => ({
  id,
  categoryId: 'masken',
  name: `Maske ${id}`,
  locationId,
  variant,
  status,
  dueState: 'ok',
  dues: [],
})

const goals: StockGoal[] = [
  { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 7 },
  { id: 'g2', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 7 },
  { id: 'g3', categoryId: 'masken', locationId: 'last', variant: '5-Punkt', target: 3 },
  { id: 'g4', categoryId: 'masken', locationId: 'last', variant: '2-Punkt', target: 3 },
]

describe('StockChart', () => {
  it('renders stacked filled, missing, and excess segments per car and excludes the default workshop without goals', () => {
    const items: Item[] = [
      // RLF: 5/7 5-Punkt (2 missing), 7/7 2-Punkt (exact)
      ...Array.from({ length: 5 }, (_, i) => mask(`r5-${i}`, 'rlf', '5-Punkt')),
      ...Array.from({ length: 7 }, (_, i) => mask(`r2-${i}`, 'rlf', '2-Punkt')),
      // LAST: 5/3 5-Punkt (2 excess), 1/3 2-Punkt (2 missing)
      ...Array.from({ length: 5 }, (_, i) => mask(`l5-${i}`, 'last', '5-Punkt')),
      mask('l2-0', 'last', '2-Punkt'),
      // Workshop (default, no goal): excluded from per-car overview
      mask('w1', 'werkstatt', '5-Punkt'),
      // Retired mask on RLF: ignored
      mask('r-ret', 'rlf', '5-Punkt', 'retired'),
    ]

    render(
      <MemoryRouter>
        <StockChart category={category} items={items} locations={locations} goals={goals} />
      </MemoryRouter>,
    )

    const region = screen.getByRole('region', { name: 'Atemschutzmasken pro Fahrzeug' })
    expect(within(region).getByRole('link', { name: 'Bestand' })).toHaveAttribute('href', '/material/kategorien/masken?ansicht=bestand')
    expect(region.querySelector('[data-location="AS-Werkstatt"]')).toBeNull()

    // RLF 5-Punkt: 5 filled, 2 missing (out of shared scale 7)
    const rlf5 = region.querySelector('[data-location="RLF"] [data-variant="5-Punkt"]')!
    expect(within(rlf5 as HTMLElement).getByText('5 / 7')).toHaveAttribute('data-tone', 'short')
    expect(rlf5.querySelector('[data-segment="filled"]')).toHaveAttribute('data-count', '5')
    expect(rlf5.querySelector('[data-segment="missing"]')).toHaveAttribute('data-count', '2')
    expect(rlf5.querySelector('[data-segment="excess"]')).toBeNull()

    // RLF 2-Punkt: 7 filled, 0 missing, 0 excess
    const rlf2 = region.querySelector('[data-location="RLF"] [data-variant="2-Punkt"]')!
    expect(within(rlf2 as HTMLElement).getByText('7 / 7')).toHaveAttribute('data-tone', 'ok')
    expect(rlf2.querySelector('[data-segment="filled"]')).toHaveAttribute('data-count', '7')
    expect(rlf2.querySelector('[data-segment="missing"]')).toBeNull()
    expect(rlf2.querySelector('[data-segment="excess"]')).toBeNull()

    // LAST 5-Punkt: 3 filled + 2 excess (LAST carMax = 5, applied to both LAST rows; RLF keeps its own carMax = 7)
    const last5 = region.querySelector('[data-location="LAST"] [data-variant="5-Punkt"]')!
    expect(within(last5 as HTMLElement).getByText('5 / 3 (+2)')).toHaveAttribute('data-tone', 'excess')
    expect(last5.querySelector('[data-segment="filled"]')).toHaveAttribute('data-count', '3')
    expect(last5.querySelector('[data-segment="filled"]')).toHaveStyle({ width: '60%' })
    expect(last5.querySelector('[data-segment="missing"]')).toBeNull()
    expect(last5.querySelector('[data-segment="excess"]')).toHaveAttribute('data-count', '2')
    expect(last5.querySelector('[data-segment="excess"]')).toHaveStyle({ width: '40%' })
    expect(
      within(last5 as HTMLElement).getByRole('img', { name: 'LAST 5-Punkt: 5 von 3 vorhanden, 2 Überbestand' }),
    ).toBeInTheDocument()

    // LAST 2-Punkt shares LAST's carMax = 5 so its 3-target aligns with 5-Punkt's 3-target (60% total)
    const last2 = region.querySelector('[data-location="LAST"] [data-variant="2-Punkt"]')!
    expect(within(last2 as HTMLElement).getByText('1 / 3')).toHaveAttribute('data-tone', 'short')
    expect(last2.querySelector('[data-segment="filled"]')).toHaveAttribute('data-count', '1')
    expect(last2.querySelector('[data-segment="filled"]')).toHaveStyle({ width: '20%' })
    expect(last2.querySelector('[data-segment="missing"]')).toHaveAttribute('data-count', '2')
    expect(last2.querySelector('[data-segment="missing"]')).toHaveStyle({ width: '40%' })
  })

  it('scales each car independently to its own max when there is no excess', () => {
    const items = [mask('l2-0', 'last', '2-Punkt'), mask('l2-1', 'last', '2-Punkt'), mask('r5-0', 'rlf', '5-Punkt')]
    render(
      <MemoryRouter>
        <StockChart category={category} items={items} locations={locations} goals={goals} showLink={false} />
      </MemoryRouter>,
    )

    const region = screen.getByRole('region', { name: 'Atemschutzmasken pro Fahrzeug' })
    expect(within(region).queryByRole('link', { name: 'Bestand' })).toBeNull()

    // LAST has target 3 on both rows, so 0/3 fills 100% red independently of RLF's target 7.
    const last5 = region.querySelector('[data-location="LAST"] [data-variant="5-Punkt"]')!
    expect(last5.querySelector('[data-segment="missing"]')).toHaveStyle({ width: '100%' })

    const rlf2 = region.querySelector('[data-location="RLF"] [data-variant="2-Punkt"]')!
    expect(rlf2.querySelector('[data-segment="missing"]')).toHaveStyle({ width: '100%' })
  })

  it('scales both rows of a car proportionally when one row has excess above the car target', () => {
    const items = Array.from({ length: 10 }, (_, i) => mask(`r5-${i}`, 'rlf', '5-Punkt'))
    render(
      <MemoryRouter>
        <StockChart
          category={category}
          items={items}
          locations={locations}
          goals={[
            { id: 'g1', categoryId: 'masken', locationId: 'rlf', variant: '5-Punkt', target: 7 },
            { id: 'g2', categoryId: 'masken', locationId: 'rlf', variant: '2-Punkt', target: 7 },
          ]}
          showLink={false}
        />
      </MemoryRouter>,
    )

    const region = screen.getByRole('region', { name: 'Atemschutzmasken pro Fahrzeug' })
    const rlf5 = region.querySelector('[data-location="RLF"] [data-variant="5-Punkt"]')!
    expect(rlf5.querySelector('[data-segment="filled"]')).toHaveStyle({ width: '70%' })
    expect(rlf5.querySelector('[data-segment="excess"]')).toHaveStyle({ width: '30%' })

    const rlf2 = region.querySelector('[data-location="RLF"] [data-variant="2-Punkt"]')!
    expect(rlf2.querySelector('[data-segment="missing"]')).toHaveStyle({ width: '70%' })
  })

  it('returns nothing when there are no vehicle locations or variants', () => {
    const { container } = render(
      <MemoryRouter>
        <StockChart
          category={{ id: 'la', name: 'Lungenautomaten' }}
          items={[]}
          locations={locations}
          goals={[]}
        />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
