import { useEffect, useState, type ReactNode } from 'react'
import { content } from '../content'
import type { Resource } from '../useResource'
import { Spinner } from './Spinner'
import { ErrorText } from './ui'

// Wait briefly before showing the spinner so fast local/cached loads never flash.
const spinnerDelayMs = 150

// The material tool needs a connection: on failure it says so instead of showing old or no data.
export default function Loaded<T>({ resource, children }: { resource: Resource<T>; children(data: T): ReactNode }) {
  const loading = !resource.error && resource.data === undefined
  const [showSpinner, setShowSpinner] = useState(false)

  useEffect(() => {
    if (!loading) {
      setShowSpinner(false)
      return
    }
    const timer = setTimeout(() => setShowSpinner(true), spinnerDelayMs)
    return () => clearTimeout(timer)
  }, [loading])

  if (resource.error) {
    // Padded, since a grouped page (Einstellungen) has none of its own.
    return (
      <div className="p-4">
        <ErrorText>{content.site.common.errors.offline}</ErrorText>
      </div>
    )
  }
  if (resource.data === undefined) {
    return showSpinner ? (
      <div className="ui-loading">
        <Spinner />
      </div>
    ) : null
  }
  return <>{children(resource.data)}</>
}
