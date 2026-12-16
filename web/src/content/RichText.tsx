import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { paths } from '../routes'
import { format } from './format'

const internalRoutes: Record<string, string> = {
  imprint: paths.imprint,
  privacy: paths.privacy,
  info: paths.info,
  login: paths.login,
  start: paths.start,
  dueList: paths.dueList,
  settings: paths.settings,
  transportDocument: paths.transportDocument,
}

const allowedSchemes = new Set(['https:', 'mailto:', 'tel:'])

// Inline token matcher for trusted CMS templates: `**bold**` and `[label](href)`.
const inlineToken = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g

function isSafeHref(href: string): boolean {
  try {
    return allowedSchemes.has(new URL(href.trim()).protocol)
  } catch {
    return false
  }
}

// Renders a CMS copy template with safe inline `**bold**` and `[label](href)` markup (no raw HTML).
// Tokens are parsed from the template *before* interpolating `values`, so user-controlled values
// can never inject links or formatting. Only known `route:` targets and `https:`, `mailto:`, `tel:`
// hrefs are rendered as links.
export function RichText({ text, values }: { text: string; values?: Record<string, string | number> }) {
  const fill = (part: string) => (values ? format(part, values) : part)
  const parts: ReactNode[] = []
  let lastIndex = 0
  let key = 0

  for (const match of text.matchAll(inlineToken)) {
    const index = match.index ?? 0
    if (index > lastIndex) parts.push(fill(text.slice(lastIndex, index)))
    if (match[1] !== undefined) {
      parts.push(<strong key={key++}>{fill(match[1])}</strong>)
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = fill(match[2])
      const href = fill(match[3]).trim()
      if (href.startsWith('route:')) {
        const target = internalRoutes[href.slice('route:'.length)]
        parts.push(
          target ? (
            <Link key={key++} to={target}>
              {label}
            </Link>
          ) : (
            label
          ),
        )
      } else if (isSafeHref(href)) {
        parts.push(
          <a key={key++} href={href}>
            {label}
          </a>,
        )
      } else {
        parts.push(label)
      }
    }
    lastIndex = index + match[0].length
  }

  if (lastIndex < text.length) parts.push(fill(text.slice(lastIndex)))
  return <Fragment>{parts}</Fragment>
}
