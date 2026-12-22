import { Navigate, useLocation } from 'react-router-dom'
import { paths } from '../routes'
import { useSession } from '../session'

// The start of the material tool: Gerätewarte see what is due, members who only record uses see the stock of the
// vehicles. A link with a filter (an older notification) always opens Fällig.
export default function MaterialStart() {
  const { canAnywhere, levelsLoaded } = useSession()
  const { search } = useLocation()
  const filtered = new URLSearchParams(search).has('geraete')
  if (!levelsLoaded && !filtered) return null
  const target = filtered || canAnywhere('check') ? paths.materialDue : paths.materialStock
  return <Navigate to={`${target}${search}`} replace />
}
