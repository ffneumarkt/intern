import { CircleUser, KeyRound, Plus, ShieldCheck } from 'lucide-react'
import { List, Note, Row, RowLabel } from '@/components/ui/list'
import { useState } from 'react'
import { PasskeyCancelledError, PasskeyExistsError, TooManyAttemptsError, tooManyAttemptsMessage, WrongPasswordError } from '../api/errors'
import {
  addPasskey,
  confirmWithPasskey,
  confirmWithPassword,
  listPasskeys,
  passkeysSupported,
  removePasskey,
  renamePasskey,
  type Passkey,
} from '../api/passkeys'
import { Field } from '../components/Field'
import LegalItems from '../components/LegalItems'
import NotificationSettings from '../components/NotificationSettings'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { SettingsFooter, SettingsHeader } from '../components/SettingsGroup'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'
import { AppButton, BlockButton } from '../components/ui'

export default function SettingsPage() {
  const { user, logout, areas, canAnywhere } = useSession()
  const resource = useResource(listPasskeys)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  // From a confirmation with an existing passkey. Adding is a second tap, because Safari may refuse
  // a second passkey dialog without a new tap.
  const [grant, setGrant] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dialogs = useDialogs()
  const { busy, once } = useBusy()

  const copy = content.auth.settings
  const pk = copy.passkeys
  const common = content.site.common

  const confirm = async () => {
    setError(null)
    try {
      setGrant(await confirmWithPasskey())
    } catch (err) {
      if (err instanceof TooManyAttemptsError) setError(tooManyAttemptsMessage)
      else if (!(err instanceof PasskeyCancelledError)) setError(pk.errors.confirmFailed)
    }
  }

  const addError = (err: unknown) => {
    if (err instanceof PasskeyCancelledError) return null
    if (err instanceof TooManyAttemptsError) return tooManyAttemptsMessage
    if (err instanceof WrongPasswordError) return pk.errors.wrongPassword
    if (err instanceof PasskeyExistsError) return pk.errors.alreadyExists
    return pk.errors.addFailed
  }

  const add = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    setError(null)
    try {
      await addPasskey(trimmed, grant ?? (await confirmWithPassword(password)))
      setName('')
      setPassword('')
      resource.reload()
    } catch (err) {
      setError(addError(err))
    } finally {
      // Each grant works once, whatever happened to the attempt.
      setGrant(null)
    }
  }

  const change = async (action: () => Promise<void>) => {
    setError(null)
    try {
      await action()
      resource.reload()
    } catch {
      setError(common.errors.saveFailed)
    }
  }

  const rename = async (key: Passkey) => {
    const answer = await dialogs.prompt({ header: pk.renameHeader, label: pk.renameLabel, value: key.name, confirmText: common.actions.save })
    if (answer) void change(() => renamePasskey(key.id, answer))
  }

  const remove = async (key: Passkey) => {
    const confirmed = await dialogs.confirm({ message: format(pk.removeConfirm, { name: key.name }), confirmText: pk.remove, destructive: true })
    if (confirmed) void change(() => removePasskey(key.id))
  }

  const hasPasskeys = (resource.data?.length ?? 0) > 0
  const loaded = resource.data !== undefined
  const needsConfirmation = passkeysSupported() && hasPasskeys && !grant
  const canAdd = passkeysSupported() && loaded && !needsConfirmation

  return (
    <Page title={copy.title} grouped>
      <List inset>
        <Row>
          <CircleUser aria-hidden="true" />
          <RowLabel>
            <h3>{user?.name}</h3>
            <p>{user?.email}</p>
          </RowLabel>
        </Row>
      </List>
      {(areas.length > 0 || canAnywhere('manage')) && (
        <List inset>
          <Row to={paths.admin} detail>
            <ShieldCheck aria-hidden="true" />
            <RowLabel>{copy.adminLink}</RowLabel>
          </Row>
        </List>
      )}
      <NotificationSettings />
      <SettingsHeader>{pk.header}</SettingsHeader>
      <List inset>
        <Loaded resource={resource}>
          {(keys) =>
            keys.length === 0 ? (
              <Row>
                <RowLabel>{pk.empty}</RowLabel>
              </Row>
            ) : (
              keys.map((key) => (
                <Row key={key.id}>
                  <KeyRound aria-hidden="true" />
                  <RowLabel>
                    {key.name}
                    <p>{format(pk.createdOn, { date: key.created })}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <AppButton color="medium" fill="outline" size="small" className="min-h-10" onClick={() => rename(key)}>
                        {pk.rename}
                      </AppButton>
                      <AppButton fill="outline" size="small" color="danger" className="min-h-10" onClick={() => remove(key)}>
                        {pk.remove}
                      </AppButton>
                    </div>
                  </RowLabel>
                </Row>
              ))
            )
          }
        </Loaded>
        {canAdd && <Field label={pk.deviceNameLabel} value={name} onChange={setName} />}
        {canAdd && !hasPasskeys && (
          <Field label={pk.passwordLabel} type="password" autoComplete="current-password" value={password} onChange={setPassword} />
        )}
      </List>
      <SettingsFooter message={error ? { text: error, role: 'alert' } : null} />
      <div className="px-4">
        {canAdd && (
          <BlockButton fill="outline" disabled={busy || !name.trim()} onClick={() => once(add)}>
            <Plus aria-hidden="true" />
            {pk.addButton}
          </BlockButton>
        )}
        {needsConfirmation && (
          <>
            <BlockButton fill="outline" disabled={busy} onClick={() => once(confirm)}>
              <KeyRound aria-hidden="true" />
              {pk.confirmButton}
            </BlockButton>
            <Note className="my-4 block text-center">
              {pk.noAccessHint}
            </Note>
          </>
        )}
      </div>
      <SettingsHeader>{copy.legalHeader}</SettingsHeader>
      <List inset>
        <LegalItems />
      </List>
      <div className="px-4">
        <BlockButton fill="clear" color="danger" onClick={logout}>
          {copy.logout}
        </BlockButton>
      </div>
    </Page>
  )
}
