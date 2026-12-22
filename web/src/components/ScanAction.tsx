import { ScanBarcode } from 'lucide-react'
import { Link } from 'react-router-dom'
import { content } from '../content'
import { paths } from '../routes'

const copy = content.material.dueList

// The „Scannen“ pill beside the heading of the material views: it opens recording a use.
export default function ScanAction() {
  return (
    <Link to={paths.recordUse} className="scan-action" title={copy.scanActionTitle} aria-label={copy.scanActionTitle}>
      <ScanBarcode aria-hidden="true" />
      <span aria-hidden="true">{copy.scanActionLabel}</span>
    </Link>
  )
}
