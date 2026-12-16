import { useState } from 'react'
import { List } from '@/components/ui/list'
import { useLocation } from 'react-router-dom'
import { SetupLinkInvalidError, TooManyAttemptsError, tooManyAttemptsMessage } from '../api/errors'
import { checkSetupLink, completeSetup } from '../api/setup'
import { Field } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { BlockButton, ErrorText, Hint } from '../components/ui'
import { content, format, RichText } from '../content'
import { paths } from '../routes'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const minLength = 10
const copy = content.auth.setup
const invalidLink = copy.invalidLink

// The member sets a first password through the link an admin passed on. The token is in the fragment of the address.
export default function SetupPage() {
  const token = useLocation().hash.slice(1)
  const resource = useResource(async () => {
    if (!token) return { name: null }
    try {
      return { name: await checkSetupLink(token) }
    } catch (err) {
      if (err instanceof SetupLinkInvalidError) return { name: null }
      throw err
    }
  })
  return (
    <Page title={copy.title}>
      <Loaded resource={resource}>
        {({ name }) => (name === null ? <ErrorText>{invalidLink}</ErrorText> : <SetupForm token={token} name={name} />)}
      </Loaded>
    </Page>
  )
}

function SetupForm({ token, name }: { token: string; name: string }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const { busy, once } = useBusy()

  const tooShort = password.length < minLength
  const differs = password !== repeat

  const save = async () => {
    if (!password || !repeat || tooShort || differs) {
      setTried(true)
      showFirstInvalid()
      return
    }
    setError(null)
    try {
      await completeSetup(token, password)
      setDone(true)
    } catch (err) {
      if (err instanceof SetupLinkInvalidError) setInvalid(true)
      else setError(err instanceof TooManyAttemptsError ? tooManyAttemptsMessage : content.site.common.errors.saveFailed)
    }
  }

  if (invalid) return <ErrorText>{invalidLink}</ErrorText>
  if (done) {
    return (
      <>
        <Hint>{copy.done}</Hint>
        <BlockButton routerLink={paths.login}>{copy.toLogin}</BlockButton>
      </>
    )
  }
  return (
    <>
      <Hint>
        <RichText text={copy.welcome} values={{ name, minLength }} />
      </Hint>
      <List>
        <Field
          label={copy.passwordLabel}
          type="password"
          autoComplete="new-password"
          enterKeyHint="next"
          value={password}
          onChange={setPassword}
          required
          error={tried ? (!password ? requiredMessage : tooShort ? format(copy.tooShort, { minLength }) : undefined) : undefined}
        />
        <Field
          label={copy.repeatLabel}
          type="password"
          autoComplete="new-password"
          enterKeyHint="done"
          value={repeat}
          onChange={setRepeat}
          required
          error={tried ? (!repeat ? requiredMessage : differs ? copy.mismatch : undefined) : undefined}
        />
      </List>
      {error && <ErrorText>{error}</ErrorText>}
      <BlockButton disabled={busy} onClick={() => once(save)}>
        {copy.submit}
      </BlockButton>
    </>
  )
}
