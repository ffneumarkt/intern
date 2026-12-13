import { useEffect, type RefObject } from 'react'

const edge = 24
const commitShare = 0.33

// Installed home-screen app (iOS and Android). Regular mobile Safari has its own left-edge back gesture,
// so the custom swipe stays off there instead of fighting the browser.
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  if ((navigator as { standalone?: boolean }).standalone === true) return true
  return window.matchMedia?.('(display-mode: standalone)').matches ?? false
}

// The iOS swipe from the left edge to go back: the page follows the finger; past a third of the width (or a fast
// flick) it slides out and goes back, otherwise it springs back. Only on pages that have a back button, and only in
// the installed PWA so mobile Safari keeps its own gesture.
export function useSwipeBack(
  view: RefObject<HTMLElement | null>,
  goBack: () => void,
  enabled: boolean,
  options?: { standalone?: boolean; onCommit?: () => void },
) {
  const active = enabled && (options?.standalone ?? isStandalone())
  const onCommit = options?.onCommit

  useEffect(() => {
    const el = view.current
    if (!el || !active) return
    let startX = 0
    let startY = 0
    let startTime = 0
    let dragging = false
    let page: HTMLElement | null = null
    let commitTimer: ReturnType<typeof setTimeout> | undefined

    const reset = (target: HTMLElement, animate: boolean) => {
      target.style.transition = animate ? 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)' : ''
      target.style.transform = ''
      target.style.boxShadow = ''
    }

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (page) reset(page, true)
        page = null
        dragging = false
        return
      }
      const touch = e.touches[0]
      const target = e.target instanceof Element ? e.target : null
      // Do not hijack touches inside horizontal scrollers (e.g. filter chips) or sliders.
      if (target?.closest('.ui-chips, input[type="range"]')) {
        page = null
        return
      }
      page = el.querySelector<HTMLElement>('.app-page')
      dragging = false
      if (!page || touch.clientX > edge || !page.querySelector('.app-back')) {
        page = null
        return
      }
      startX = touch.clientX
      startY = touch.clientY
      startTime = e.timeStamp
    }

    const onMove = (e: TouchEvent) => {
      if (!page) return
      if (e.touches.length !== 1) {
        reset(page, true)
        page = null
        dragging = false
        return
      }
      const touch = e.touches[0]
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY
      if (!dragging) {
        // A mostly vertical move is a scroll, not a swipe.
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
          page = null
          return
        }
        if (dx < 8) return
        dragging = true
      }
      // Lock vertical scrolling once horizontal drag is engaged.
      if (e.cancelable) e.preventDefault()
      page.style.transition = 'none'
      page.style.transform = `translateX(${Math.max(dx, 0)}px)`
      page.style.boxShadow = '-8px 0 24px rgba(0, 0, 0, 0.18)'
    }

    const onEnd = (e: TouchEvent) => {
      if (!page || !dragging) {
        page = null
        dragging = false
        return
      }
      const target = page
      const touch = e.changedTouches[0]
      const dx = touch ? touch.clientX - startX : 0
      const fast = dx / Math.max(e.timeStamp - startTime, 1) > 0.5
      const commit = e.type !== 'touchcancel' && (dx > el.clientWidth * commitShare || (fast && dx > 40))
      page = null
      dragging = false
      if (!commit) {
        reset(target, true)
        return
      }
      onCommit?.()
      target.style.transition = 'transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1)'
      target.style.transform = 'translateX(100%)'
      // Let the slide-out finish before swapping the route, or run right away if reduced motion is on.
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      if (reduced) {
        reset(target, false)
        goBack()
      } else {
        commitTimer = setTimeout(() => {
          reset(target, false)
          goBack()
        }, 160)
      }
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      clearTimeout(commitTimer)
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [view, goBack, active, onCommit])
}
