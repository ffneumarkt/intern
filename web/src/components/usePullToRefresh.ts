import { useEffect, useRef, useState, type RefObject } from 'react'

// Damped pull distance (in px) required to trigger a refresh, and the maximum rubber-band travel.
const threshold = 56
const maxPull = 96
const restHeight = 44
const minRefreshMs = 300

export interface PullState {
  // Current visual offset of the indicator (0 when idle).
  pull: number
  // True once pulled past the release threshold.
  ready: boolean
  // True while the refresh callback is running.
  refreshing: boolean
  // True while the finger is dragging (disables spring transition).
  dragging: boolean
}

// iOS-style rubber-band pull-to-refresh attached to the enclosing `.app-view` scroll container.
// Only engages when scrolled to the very top, dragging downward with one finger.
export function usePullToRefresh(host: RefObject<HTMLElement | null>, onRefresh?: () => Promise<void> | void): PullState {
  const [state, setState] = useState<PullState>({ pull: 0, ready: false, refreshing: false, dragging: false })
  const refreshRef = useRef(onRefresh)
  refreshRef.current = onRefresh
  const activeRefresh = useRef(false)

  useEffect(() => {
    if (!onRefresh) return
    const scroller = host.current?.closest<HTMLElement>('.app-view')
    if (!scroller) return

    let startY = 0
    let startX = 0
    let tracking = false
    let dragging = false
    let currentPull = 0
    let crossed = false
    let alive = true

    const onStart = (e: TouchEvent) => {
      if (activeRefresh.current || e.touches.length !== 1) return
      if (scroller.scrollTop > 0) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"], .ui-chips')) return
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      tracking = true
      dragging = false
      currentPull = 0
      crossed = false
    }

    const onMove = (e: TouchEvent) => {
      if (!tracking || activeRefresh.current) return
      if (e.touches.length !== 1 || scroller.scrollTop > 0) {
        tracking = false
        if (dragging) {
          dragging = false
          setState({ pull: 0, ready: false, refreshing: false, dragging: false })
        }
        return
      }
      const dx = e.touches[0].clientX - startX
      const dy = e.touches[0].clientY - startY
      if (!dragging) {
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
          tracking = false
          return
        }
        if (dy < 8) return
        dragging = true
      }
      if (e.cancelable) e.preventDefault()
      // Rubber-band curve: responsive at first, progressively stiffer near maxPull.
      currentPull = Math.round(maxPull * (1 - Math.exp(-dy / 160)))
      const ready = currentPull >= threshold
      if (ready && !crossed) {
        crossed = true
        navigator.vibrate?.(10)
      } else if (!ready) {
        crossed = false
      }
      setState({ pull: currentPull, ready, refreshing: false, dragging: true })
    }

    const onEnd = () => {
      if (!tracking) return
      tracking = false
      if (!dragging) return
      dragging = false
      if (currentPull < threshold || !refreshRef.current) {
        setState({ pull: 0, ready: false, refreshing: false, dragging: false })
        return
      }
      activeRefresh.current = true
      setState({ pull: restHeight, ready: true, refreshing: true, dragging: false })
      const started = Date.now()
      Promise.resolve(refreshRef.current())
        .catch(() => {})
        .finally(() => {
          const wait = Math.max(0, minRefreshMs - (Date.now() - started))
          setTimeout(() => {
            activeRefresh.current = false
            if (alive) setState({ pull: 0, ready: false, refreshing: false, dragging: false })
          }, wait)
        })
    }

    scroller.addEventListener('touchstart', onStart, { passive: true })
    scroller.addEventListener('touchmove', onMove, { passive: false })
    scroller.addEventListener('touchend', onEnd)
    scroller.addEventListener('touchcancel', onEnd)
    return () => {
      alive = false
      scroller.removeEventListener('touchstart', onStart)
      scroller.removeEventListener('touchmove', onMove)
      scroller.removeEventListener('touchend', onEnd)
      scroller.removeEventListener('touchcancel', onEnd)
    }
  }, [host, Boolean(onRefresh)])

  return state
}
