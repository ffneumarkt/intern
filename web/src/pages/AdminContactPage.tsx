import { useState } from 'react'
import { List } from '@/components/ui/list'
import { loadContact, updateContact, type Contact } from '../api/contact'
import { Field } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { ActionBar, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.admin.contact
const common = content.site.common

// The person the Impressum and the Datenschutzerklärung name.
export default function AdminContactPage() {
  const { holds } = useSession()
  const resource = useResource(loadContact)
  return (
    <Page title={copy.title} back={paths.admin}>
      {holds('members') ? <Loaded resource={resource}>{(contact) => <ContactForm contact={contact} />}</Loaded> : <NoAccess />}
    </Page>
  )
}

function ContactForm({ contact }: { contact: Contact }) {
  const [draft, setDraft] = useState(contact)
  const [tried, setTried] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const field = (key: keyof Contact) => ({
    label: copy.fields[key],
    value: draft[key],
    onChange: (value: string) => {
      setSaved(false)
      setDraft((prev) => ({ ...prev, [key]: value }))
    },
    required: true,
    error: tried && !draft[key].trim() ? requiredMessage : undefined,
  })

  const save = () =>
    once(async () => {
      const next: Contact = { name: draft.name.trim(), role: draft.role.trim(), email: draft.email.trim(), phone: draft.phone.trim() }
      if (Object.values(next).some((value) => !value)) {
        setTried(true)
        showFirstInvalid()
        return
      }
      setError(null)
      setSaved(false)
      try {
        await updateContact(next)
        setSaved(true)
      } catch {
        setError(common.errors.saveFailed)
      }
    })

  return (
    <>
      <List>
        <Field {...field('name')} />
        <Field {...field('role')} />
        <Field {...field('email')} type="email" autoComplete="off" autoCapitalize="off" />
        <Field {...field('phone')} type="tel" autoComplete="off" />
      </List>
      <Hint>{copy.hint}</Hint>
      {saved && <Hint>{common.status.saved}</Hint>}
      <ErrorText role="alert">{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={save}>
          {common.actions.save}
        </BlockButton>
      </ActionBar>
    </>
  )
}
