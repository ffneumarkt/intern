import { KeyRound } from 'lucide-react'
import { List } from '@/components/ui/list'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PasskeyCancelledError, TooManyAttemptsError, tooManyAttemptsMessage } from '../api/errors'
import { passkeysSupported } from '../api/passkeys'
import { Field } from '../components/Field'
import { showFirstInvalid, requiredMessage } from '../components/required'
import Page from '../components/Page'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { BlockButton, ErrorText, Hint } from '../components/ui'

export default function LoginPage() {
  const { login, loginWithPasskey } = useSession()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [failed, setFailed] = useState(false)
  // Set when the form is sent with a field empty: only then do the required fields show their error.
  const [tried, setTried] = useState(false)
  const [passkeyFailed, setPasskeyFailed] = useState(false)
  const [tooMany, setTooMany] = useState(false)
  const { busy, once } = useBusy()

  const signInWithPasskey = async () => {
    setFailed(false)
    setPasskeyFailed(false)
    setTooMany(false)
    try {
      await loginWithPasskey()
      navigate(paths.dueList, { replace: true })
    } catch (err) {
      if (err instanceof TooManyAttemptsError) setTooMany(true)
      else if (!(err instanceof PasskeyCancelledError)) setPasskeyFailed(true)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setTried(true)
      showFirstInvalid()
      return
    }
    setFailed(false)
    setPasskeyFailed(false)
    setTooMany(false)
    try {
      await login(email, password)
      navigate(paths.dueList, { replace: true })
    } catch (err) {
      if (err instanceof TooManyAttemptsError) setTooMany(true)
      else setFailed(true)
    }
  }

  const copy = content.auth.login

  return (
    <Page title={copy.title}>
      <img className="login-logo" src="/icons/intern-192.png" alt="" width="72" height="72" />
      {passkeysSupported() && (
        <>
          <BlockButton className="ui-button" disabled={busy} onClick={() => once(signInWithPasskey)}>
            <KeyRound aria-hidden="true" />
            {copy.passkeyButton}
          </BlockButton>
          {passkeyFailed && <ErrorText>{copy.passkeyFailed}</ErrorText>}
          <Hint center>
            {copy.orPasswordHint}
          </Hint>
        </>
      )}
      {/* noValidate: on iOS, Ionic's input shim adds an empty copy of the focused field to the form, with its
          `required`. The browser's validation then refuses the submit without a word, so Enter does nothing.
          The server rejects an empty or wrong login anyway. */}
      <form noValidate onSubmit={submit}>
        <List>
          <Field
            label={copy.emailLabel}
            type="email"
            autoComplete="username"
            enterKeyHint="next"
            value={email}
            onChange={setEmail}
            required
            placeholderOnly
            error={tried && !email.trim() ? requiredMessage : undefined}
          />
          <Field
            label={copy.passwordLabel}
            type="password"
            autoComplete="current-password"
            enterKeyHint="go"
            value={password}
            onChange={setPassword}
            required
            placeholderOnly
            error={tried && !password ? requiredMessage : undefined}
          />
        </List>
        {failed && <ErrorText>{copy.failed}</ErrorText>}
        {tooMany && <ErrorText>{tooManyAttemptsMessage}</ErrorText>}
        {/* Enter submits through the form's default button. Ionic's button adds its own hidden one only after
            its lazy component has rendered; until then a form with two text fields would ignore Enter. */}
        <button type="submit" hidden data-testid="enter-submit" tabIndex={-1} aria-hidden="true" />
        <BlockButton className="ui-button" fill={passkeysSupported() ? 'outline' : 'solid'} type="submit">
          {copy.submit}
        </BlockButton>
      </form>
    </Page>
  )
}
