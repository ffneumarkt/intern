import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from './session'

export interface Resource<T> {
  data?: T
  error?: unknown
  reload(): Promise<void>
}

// Loads when the page is entered (it mounts then) and when the connection
// returns. Permissions reload along with the data, so a failed load at start does not stick.
export function useResource<T>(load: () => Promise<T>): Resource<T> {
  const { reloadLevels } = useSession()
  const [state, setState] = useState<{ data?: T; error?: unknown }>({})
  const latestLoad = useRef(load)
  latestLoad.current = load
  const latestRequest = useRef(0)

  const reload = useCallback(async () => {
    const request = ++latestRequest.current
    void reloadLevels()
    try {
      const data = await latestLoad.current()
      if (request === latestRequest.current) setState({ data })
    } catch (error: unknown) {
      if (request === latestRequest.current) setState({ error })
    }
  }, [reloadLevels])

  useEffect(() => {
    void reload()
    const onOnline = () => void reload()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [reload])

  return { ...state, reload }
}
