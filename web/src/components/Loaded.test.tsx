import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Loaded from './Loaded'

describe('Loaded', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits briefly before showing the spinner so fast loads do not flash', () => {
    vi.useFakeTimers()
    const { rerender } = render(
      <Loaded resource={{ reload: async () => {} }}>{() => <p>Inhalt</p>}</Loaded>,
    )
    expect(screen.queryByRole('status')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(screen.getByRole('status', { name: 'Wird geladen …' })).toBeInTheDocument()

    rerender(
      <Loaded resource={{ data: 'ok', reload: async () => {} }}>{() => <p>Inhalt</p>}</Loaded>,
    )
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByText('Inhalt')).toBeInTheDocument()
  })
})
