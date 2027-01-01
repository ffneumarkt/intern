import { useCallback, useEffect, useRef, useState } from 'react'

export interface Countdown {
  // Whole seconds left, rounded up.
  remaining: number
  running: boolean
  // Stopped on the way; resume goes on from there.
  paused: boolean
  done: boolean
  // Starts, or starts over.
  start(): void
  pause(): void
  resume(): void
  reset(): void
}

// A countdown from a start timestamp rather than counted ticks, so a locked screen or a throttled
// background tab does not slow it. It asks the browser to keep the screen awake while it runs and
// vibrates at zero, both where supported.
export function useCountdown(seconds: number): Countdown {
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [done, setDone] = useState(false)
  const [paused, setPaused] = useState(false)
  const lock = useRef<WakeLockSentinel | null>(null)
  // Guards a wake lock that resolves after the countdown was reset or the component left.
  const generation = useRef(0)

  const releaseLock = useCallback(() => {
    generation.current++
    const held = lock.current
    lock.current = null
    held?.release().catch(() => undefined)
  }, [])

  const running = startedAt !== null && !done && !paused
  const remaining = startedAt === null ? seconds : Math.max(0, Math.ceil(seconds - (now - startedAt) / 1000))

  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])

  useEffect(() => {
    if (!running || remaining > 0) return
    setDone(true)
    navigator.vibrate?.([300, 100, 300])
    releaseLock()
  }, [running, remaining, releaseLock])

  useEffect(() => releaseLock, [releaseLock])

  // Runs as if it had started at `from`.
  const run = useCallback((from: number, at: number) => {
    releaseLock()
    const mine = generation.current
    setStartedAt(from)
    setNow(at)
    setDone(false)
    setPaused(false)
    navigator.wakeLock
      ?.request('screen')
      .then((sentinel) => {
        if (generation.current === mine) lock.current = sentinel
        else sentinel.release().catch(() => undefined)
      })
      .catch(() => undefined)
  }, [releaseLock])

  const start = useCallback(() => {
    const at = Date.now()
    run(at, at)
  }, [run])

  // `now` stays at the last tick while paused, so what was shown is what is left.
  const pause = useCallback(() => {
    if (!running) return
    releaseLock()
    setPaused(true)
  }, [running, releaseLock])

  const resume = useCallback(() => {
    if (!paused || startedAt === null) return
    const at = Date.now()
    run(at - (now - startedAt), at)
  }, [paused, startedAt, now, run])

  const reset = useCallback(() => {
    releaseLock()
    setStartedAt(null)
    setDone(false)
    setPaused(false)
  }, [releaseLock])

  return { remaining, running, paused, done, start, pause, resume, reset }
}
