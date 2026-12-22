import { useState } from 'react'
import { List, ListHeader } from '@/components/ui/list'
import { useNavigate, useParams } from 'react-router-dom'
import {
  allAreas,
  areaLabels,
  createMember,
  getMember,
  grantArea,
  issueSetupLink,
  listMembers,
  listPermissions,
  listRights,
  revokeArea,
  setPermission,
  updateMember,
  type Area,
  type Issued,
  type Member,
} from '../api/admin'
import type { Level } from '../api/auth'
import { AdminRefusedError } from '../api/errors'
import { listCategories } from '../api/material'
import { CheckboxField, Field, SelectField } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import SetupLinkPanel from '../components/SetupLinkPanel'
import { useDialogs } from '../components/useDialogs'
import { ActionBar, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const load = async () => {
  const [members, permissions, rights, categories] = await Promise.all([listMembers(), listPermissions(), listRights(), listCategories()])
  return { members, permissions, rights, categories }
}

const copy = content.admin.members
const common = content.site.common
const levelLabels: Record<Level | 'none', string> = copy.levels

// One page for a new member (no id) and for an existing one.
export default function MemberEditPage() {
  const { memberId } = useParams()
  const { holds } = useSession()
  const navigate = useNavigate()
  const resource = useResource(load)
  // Apart from the rest, which reloads after each change: every load of the address is an entry in the log.
  const address = useResource(async () => (memberId ? (await getMember(memberId)).email : ''))
  const [savedEmail, setSavedEmail] = useState<string | null>(null)
  const [issued, setIssued] = useState<{ token: string; name: string } | null>(null)
  return (
    <Page title={memberId ? copy.editTitle : copy.newTitle} back={paths.adminMembers}>
      {!holds('members') ? (
        <NoAccess />
      ) : (
        <Loaded resource={resource}>
          {(data) => {
            const member = data.members.find((m) => m.id === memberId)
            if (memberId && !member) return <p>{copy.notFound}</p>
            if (issued) return <SetupLinkPanel {...issued} onDone={() => (memberId ? setIssued(null) : navigate(paths.adminMembers))} />
            if (!member) return <NewMember onIssued={(token, name) => setIssued({ token, name })} />
            return (
              <Loaded resource={address}>
                {(email) => (
                  <MemberDetails
                    key={member.id}
                    member={member}
                    email={savedEmail ?? email}
                    data={data}
                    onChange={resource.reload}
                    onEmailSaved={setSavedEmail}
                    onIssued={(token) => setIssued({ token, name: member.name })}
                  />
                )}
              </Loaded>
            )
          }}
        </Loaded>
      )}
    </Page>
  )
}

function useIdentity(initial: { name: string; email: string }, save: (name: string, email: string) => Promise<void>) {
  const [name, setName] = useState(initial.name)
  const [email, setEmail] = useState(initial.email)
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()
  const submit = () =>
    once(async () => {
      if (!name.trim() || !email.trim()) {
        setTried(true)
        showFirstInvalid()
        return
      }
      setError(null)
      try {
        await save(name.trim(), email.trim())
      } catch (err) {
        setError(err instanceof AdminRefusedError ? copy.identityRefused : common.errors.saveFailed)
      }
    })
  const fields = (
    <>
      <List>
        <Field label={copy.nameLabel} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
        <Field label={copy.emailLabel} type="email" autoComplete="off" autoCapitalize="off" value={email} onChange={setEmail} required error={tried && !email.trim() ? requiredMessage : undefined} />
      </List>
      <ErrorText>{error}</ErrorText>
    </>
  )
  return { fields, submit, busy }
}

function NewMember({ onIssued }: { onIssued(token: string, name: string): void }) {
  const { fields, submit, busy } = useIdentity({ name: '', email: '' }, async (name, email) => {
    const issued: Issued = await createMember(name, email)
    onIssued(issued.token, name)
  })
  return (
    <>
      {fields}
      <ActionBar>
        <BlockButton disabled={busy} onClick={submit}>
          {copy.createSubmit}
        </BlockButton>
      </ActionBar>
    </>
  )
}

interface DetailsProps {
  member: Member
  email: string
  data: { permissions: Awaited<ReturnType<typeof listPermissions>>; rights: Awaited<ReturnType<typeof listRights>>; categories: Awaited<ReturnType<typeof listCategories>> }
  onChange(): void
  onEmailSaved(email: string): void
  onIssued(token: string): void
}

function MemberDetails({ member, email: loadedEmail, data, onChange, onEmailSaved, onIssued }: DetailsProps) {
  const { confirm } = useDialogs()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const { fields, submit, busy } = useIdentity({ name: member.name, email: loadedEmail }, async (name, email) => {
    await updateMember(member.id, { name, email })
    onEmailSaved(email)
    setSaved(true)
    onChange()
  })

  // Runs a change on the server and reloads; a refusal gets its own sentence.
  const change = async (action: () => Promise<unknown>, refusal: string) => {
    setError(null)
    setSaved(false)
    try {
      await action()
      onChange()
    } catch (err) {
      setError(err instanceof AdminRefusedError ? refusal : common.errors.saveFailed)
    }
  }

  const link = () =>
    change(async () => onIssued((await issueSetupLink(member.id)).token), copy.setupLinkRefused)

  const toggleActive = async () => {
    const deactivate = !member.deactivated
    const message = format(deactivate ? copy.deactivateConfirm : copy.reactivateConfirm, { name: member.name })
    if (!(await confirm({ message, confirmText: deactivate ? copy.deactivate : copy.activateConfirmText, destructive: deactivate }))) return
    await change(() => updateMember(member.id, { deactivated: deactivate }), copy.lastAdminRefused)
  }

  const levelOf = (categoryId: string) => data.permissions.find((p) => p.userId === member.id && p.categoryId === categoryId)
  const rightOf = (area: Area) => data.rights.find((r) => r.userId === member.id && r.area === area)

  return (
    <>
      {fields}
      {saved && <Hint>{common.status.saved}</Hint>}
      <BlockButton disabled={busy} onClick={submit}>
        {common.actions.save}
      </BlockButton>
      <ErrorText>{error}</ErrorText>
      <List>
        <ListHeader>{copy.permissionsHeader}</ListHeader>
        {data.categories.map((c) => (
          <SelectField
            key={c.id}
            label={c.name}
            value={levelOf(c.id)?.level ?? 'none'}
            onChange={(value) =>
              change(() => setPermission(member.id, c.id, levelOf(c.id), value === 'none' ? null : (value as Level)), common.errors.notAllowed)
            }
          >
            {(Object.keys(levelLabels) as (Level | 'none')[]).map((level) => (
              <option key={level} value={level}>
                {levelLabels[level]}
              </option>
            ))}
          </SelectField>
        ))}
      </List>
      <List>
        <ListHeader>{copy.adminAreasHeader}</ListHeader>
        {allAreas.map((area) => (
          <CheckboxField
            key={area}
            label={areaLabels[area]}
            checked={rightOf(area) !== undefined}
            onChange={(on) => {
              const right = rightOf(area)
              if (on === (right !== undefined)) return
              void change(() => (on ? grantArea(member.id, area) : revokeArea(right!.id)), copy.lastAdminRefused)
            }}
          />
        ))}
      </List>
      <Hint>{copy.membersAdminHint}</Hint>
      <Hint>{copy.viewLoggedHint}</Hint>
      <BlockButton fill="outline" onClick={link}>
        {copy.newSetupLink}
      </BlockButton>
      <BlockButton color={member.deactivated ? undefined : 'danger'} fill="clear" onClick={toggleActive}>
        {member.deactivated ? copy.reactivate : copy.deactivate}
      </BlockButton>
    </>
  )
}
