import { useState } from 'react'
import { List, Row, RowLabel } from '@/components/ui/list'
import { areaLabels, listLog, type LogEntry, type LogPage } from '../api/admin'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { ActionBar, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.admin.log
const levels: Record<string, string> = content.admin.members.levels
const collections: Record<string, string> = copy.collections
const fieldNames: Record<string, string> = copy.fields

const time = new Intl.DateTimeFormat(content.site.app.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: content.site.app.timeZone })

const level = (value?: string) => levels[value ?? ''] ?? levels.none

// What happened, in a few words.
function describe(e: LogEntry): string {
  if (e.collection === 'admin_rights') return format(e.action === 'delete' ? copy.revoke : copy.grant, { area: e.area ? areaLabels[e.area] : '' })
  if (e.collection === 'permissions') return format(copy.permission, { category: e.category || copy.unknown, from: level(e.from), to: level(e.to) })
  if (e.collection === 'users' && e.fields.includes('setupLink')) return copy.setupLink
  if (e.collection === 'users' && e.to) return e.to === 'deactivated' ? copy.deactivated : copy.reactivated
  if (e.fields.includes('order')) return format(copy.order, { what: collections[e.collection] ?? copy.collections.other })
  return format(copy.actions[e.action], { what: collections[e.collection] ?? copy.collections.other })
}

// Who changed what, for holders of the Protokoll right. It names the changed fields, never their values.
export default function AdminLogPage() {
  const { holds } = useSession()
  return (
    <Page title={copy.title} back={paths.admin}>
      {holds('audit') ? <Log /> : <NoAccess />}
    </Page>
  )
}

function Log() {
  const resource = useResource(() => listLog())
  return (
    <>
      <Hint>{copy.retentionHint}</Hint>
      <Loaded resource={resource}>{(first) => <Entries first={first} />}</Loaded>
    </>
  )
}

function Entries({ first }: { first: LogPage }) {
  const [older, setOlder] = useState<LogPage[]>([])
  const [failed, setFailed] = useState(false)
  const { busy, once } = useBusy()
  const pages = [first, ...older]
  const before = pages[pages.length - 1].before
  const entries = pages.flatMap((p) => p.entries)

  const more = () =>
    once(async () => {
      setFailed(false)
      try {
        const next = await listLog(before)
        setOlder((prev) => [...prev, next])
      } catch {
        setFailed(true)
      }
    })

  if (entries.length === 0) return <p className="ui-empty">{copy.empty}</p>
  return (
    <>
      <List>
        {entries.map((e) => {
          const fields = e.fields.map((f) => fieldNames[f]).filter(Boolean)
          // A permission says it all in its title.
          const details = [e.target, e.collection !== 'permissions' && fields.join(', ')].filter(Boolean).join(': ')
          return (
            <Row key={e.id}>
              <RowLabel>
                {describe(e)}
                {details && <p>{details}</p>}
                <p>{format(copy.byline, { admin: e.admin || copy.unknown, time: time.format(new Date(e.at.replace(' ', 'T'))) })}</p>
              </RowLabel>
            </Row>
          )
        })}
      </List>
      {failed && <ErrorText role="alert">{content.site.common.errors.offline}</ErrorText>}
      {before && (
        <ActionBar>
          <BlockButton fill="outline" disabled={busy} onClick={more}>
            {copy.more}
          </BlockButton>
        </ActionBar>
      )}
    </>
  )
}
