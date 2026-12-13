import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usePullToRefresh } from './usePullToRefresh'

function Harness({ onRefresh }: { onRefresh?: () => Promise<void> | void }) {
  const host = useRef<HTMLDivElement>(null)
  const ptr = usePullToRefresh(host, onRefresh)
  return (
    <div className="app-view">
      <div className="app-page" ref={host} data-pull={ptr.pull} data-ready={ptr.ready} data-refreshing={ptr.refreshing}>
        content
      </div>
    </div>
  )
}

const touch = (clientX: number, clientY: number) => ({ clientX, clientY })

describe('usePullToRefresh', () => {
  it('pulls with rubber-band damping and calls onRefresh past the threshold', async () => {
    let resolveRefresh!: () => void
    const onRefresh = vi.fn(() => new Promise<void>((r) => { resolveRefresh = r }))
    const { container } = render(<Harness onRefresh={onRefresh} />)
    const view = container.querySelector<HTMLElement>('.app-view')!
    const page = container.querySelector<HTMLElement>('.app-page')!

    fireEvent.touchStart(view, { touches: [touch(100, 100)] })
    fireEvent.touchMove(view, { touches: [touch(100, 260)] })
    expect(Number(page.dataset.pull)).toBeGreaterThanOrEqual(56)
    expect(page.dataset.ready).toBe('true')

    fireEvent.touchEnd(view, { changedTouches: [touch(100, 260)] })
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(page.dataset.refreshing).toBe('true')

    await act(async () => {
      resolveRefresh()
    })
    await waitFor(() => expect(page.dataset.refreshing).toBe('false'))
    expect(page.dataset.pull).toBe('0')
  })

  it('does not trigger when scrolled down or pulled less than threshold', () => {
    const onRefresh = vi.fn()
    const { container } = render(<Harness onRefresh={onRefresh} />)
    const view = container.querySelector<HTMLElement>('.app-view')!
    const page = container.querySelector<HTMLElement>('.app-page')!

    // Short pull springs back without refreshing
    fireEvent.touchStart(view, { touches: [touch(100, 100)] })
    fireEvent.touchMove(view, { touches: [touch(100, 130)] })
    fireEvent.touchEnd(view, { changedTouches: [touch(100, 130)] })
    expect(onRefresh).not.toHaveBeenCalled()
    expect(page.dataset.pull).toBe('0')

    // Scrolled down ignores pull completely
    view.scrollTop = 40
    fireEvent.touchStart(view, { touches: [touch(100, 100)] })
    fireEvent.touchMove(view, { touches: [touch(100, 300)] })
    fireEvent.touchEnd(view, { changedTouches: [touch(100, 300)] })
    expect(onRefresh).not.toHaveBeenCalled()
  })
})
