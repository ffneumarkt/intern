import { fireEvent, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSwipeBack } from './useSwipeBack'

function Harness({ goBack, enabled = true, standalone = true, onCommit }: { goBack(): void; enabled?: boolean; standalone?: boolean; onCommit?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useSwipeBack(ref, goBack, enabled, { standalone, onCommit })
  return (
    <div className="app-view" ref={ref}>
      <div className="app-page">
        <button type="button" className="app-back">
          Zurück
        </button>
        <div className="ui-chips">
          <button type="button">Alle</button>
        </div>
      </div>
    </div>
  )
}

const touch = (clientX: number, clientY = 100) => ({ clientX, clientY })

describe('useSwipeBack', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays inactive outside standalone mode so Safari keeps its own edge gesture', () => {
    const goBack = vi.fn()
    const { container } = render(<Harness goBack={goBack} standalone={false} />)
    const view = container.querySelector('.app-view')!
    Object.defineProperty(view, 'clientWidth', { value: 390, configurable: true })

    fireEvent.touchStart(view, { touches: [touch(10)] })
    fireEvent.touchMove(view, { touches: [touch(200)] })
    fireEvent.touchEnd(view, { changedTouches: [touch(200)] })

    expect(goBack).not.toHaveBeenCalled()
  })

  it('commits goBack when dragged past a third of the width in standalone mode', () => {
    vi.useFakeTimers()
    const goBack = vi.fn()
    const onCommit = vi.fn()
    const { container } = render(<Harness goBack={goBack} standalone onCommit={onCommit} />)
    const view = container.querySelector('.app-view')!
    const page = container.querySelector<HTMLElement>('.app-page')!
    Object.defineProperty(view, 'clientWidth', { value: 390, configurable: true })

    fireEvent.touchStart(view, { touches: [touch(10)] })
    fireEvent.touchMove(view, { touches: [touch(180)] })
    expect(page.style.transform).toBe('translateX(170px)')

    fireEvent.touchEnd(view, { changedTouches: [touch(180)] })
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(page.style.transform).toBe('translateX(100%)')

    vi.advanceTimersByTime(170)
    expect(goBack).toHaveBeenCalledTimes(1)
    expect(page.style.transform).toBe('')
  })

  it('cancels on mostly vertical scroll and ignores touches inside chip scrollers', () => {
    const goBack = vi.fn()
    const { container } = render(<Harness goBack={goBack} standalone />)
    const view = container.querySelector('.app-view')!
    const page = container.querySelector<HTMLElement>('.app-page')!
    const chip = container.querySelector('.ui-chips button')!
    Object.defineProperty(view, 'clientWidth', { value: 390, configurable: true })

    // Vertical scroll cancels horizontal drag
    fireEvent.touchStart(view, { touches: [touch(10, 100)] })
    fireEvent.touchMove(view, { touches: [touch(14, 140)] })
    fireEvent.touchMove(view, { touches: [touch(200, 140)] })
    fireEvent.touchEnd(view, { changedTouches: [touch(200, 140)] })
    expect(goBack).not.toHaveBeenCalled()
    expect(page.style.transform).toBe('')

    // Starting inside horizontal chips is ignored
    fireEvent.touchStart(chip, { touches: [touch(10, 100)] })
    fireEvent.touchMove(chip, { touches: [touch(200, 100)] })
    fireEvent.touchEnd(chip, { changedTouches: [touch(200, 100)] })
    expect(goBack).not.toHaveBeenCalled()
  })

  it('ignores multi-touch gestures', () => {
    const goBack = vi.fn()
    const { container } = render(<Harness goBack={goBack} standalone />)
    const view = container.querySelector('.app-view')!
    Object.defineProperty(view, 'clientWidth', { value: 390, configurable: true })

    fireEvent.touchStart(view, { touches: [touch(10), touch(20)] })
    fireEvent.touchMove(view, { touches: [touch(200), touch(210)] })
    fireEvent.touchEnd(view, { changedTouches: [touch(200)] })
    expect(goBack).not.toHaveBeenCalled()
  })
})
