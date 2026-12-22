import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DueStateBadge, { ItemStateBadge } from './DueStateBadge'
import type { Item } from '../api/material'

const tone = (text: string) => screen.getByText(text).getAttribute('data-tone')

const item = (extra: Partial<Item>): Item => ({ id: 'm', categoryId: 'masken', name: 'Maske', status: 'active', dueState: 'ok', dues: [], ...extra })

describe('DueStateBadge', () => {
  it('names an open action step in red', () => {
    render(<DueStateBadge state="care" care={{ id: 'waschen', label: 'Zu waschen', done: 'Gewaschen' }} />)
    expect(tone('Zu waschen')).toBe('danger')
  })

  it('shows a wait with its end in amber', () => {
    render(<DueStateBadge state="waiting" care={{ id: 'trocknen', label: 'Trocknet', done: '', until: '2026-12-23' }} />)
    expect(tone('Trocknet bis 23.12.')).toBe('warn')
  })

  it('shows an item ready for its check in red', () => {
    render(<DueStateBadge state="toCheck" />)
    expect(tone('Zu prüfen')).toBe('danger')
  })

  it('shows a retired item in grey, whatever its state', () => {
    render(<ItemStateBadge item={item({ status: 'retired', dueState: 'ok' })} />)
    expect(tone('Ausgeschieden')).toBe('muted')
  })

  it('shows the care step of an item', () => {
    render(<ItemStateBadge item={item({ dueState: 'care', care: { id: 'waschen', label: 'Zu waschen', done: 'Gewaschen' } })} />)
    expect(tone('Zu waschen')).toBe('danger')
  })
})
