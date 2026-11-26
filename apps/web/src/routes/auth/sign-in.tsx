import { signInSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { signInWithPasskey } from '../../lib/passkeys'
import { urlErrorMessage, useAction } from '../../lib/use-action'
import { texts } from '../../lib/texts'

/** /auth/sign-in — passkey, password, and Google when configured. Signing in never sends an email */
export default function SignIn() {
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/')
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const urlError = urlErrorMessage(params.get('error'))
  /** EMAIL_VERIFICATION on: an account that hasn't opened its confirmation link yet */
  const [unverified, setUnverified] = useState<string | null>(null)
  const renew = useCallback(() => setResetKey((k) => k + 1), [])

  const waitingForCaptcha = !!config.turnstileSiteKey && !token

  // Reload the session before leaving, or the next page would still see "signed out"
  async function done() {
    await refetch()
    navigate(next, { replace: true })
  }

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const err = await a.run(() => signIn.email({ ...parsed.data, fetchOptions: captchaHeaders(token) }))
    renew() // a Turnstile token works once
    setUnverified(err?.code === 'EMAIL_NOT_VERIFIED' ? parsed.data.email : null)
    if (!err) return done()
  }

  // One Turnstile widget for all three ways in; a token works once, so it is renewed after each try
  async function onPasskey() {
    const err = await a.run(() => signInWithPasskey(token))
    setResetKey((k) => k + 1)
    if (!err) return done()
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({
        provider: 'google',
        callbackURL: next,
        errorCallbackURL: `/auth/sign-in?next=${encodeURIComponent(next)}`,
        fetchOptions: captchaHeaders(token),
      }),
    )
    setResetKey((k) => k + 1)
  }

  return (
    <main>
      <p>
        <Link to="/">{texts.common.home}</Link>
      </p>
      <h1>{texts.signIn.title}</h1>
      <Messages error={urlError} />
      {/* the bot check, shared by the passkey, Google and password sign-in below */}
      <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />

      <p>
        <button type="button" onClick={onPasskey} disabled={a.busy || waitingForCaptcha}>
          {texts.signIn.withPasskey}
        </button>
      </p>
      {config.google && (
        <p>
          <button type="button" onClick={onGoogle} disabled={a.busy || waitingForCaptcha}>
            {texts.signIn.withGoogle}
          </button>
        </p>
      )}

      <form onSubmit={onPassword}>
        <p>
          <label>
            {texts.common.email} <input name="email" type="email" autoComplete="email" required />
          </label>
        </p>
        <p>
          <label>
            {texts.common.password} <input name="password" type="password" autoComplete="current-password" required />
          </label>
        </p>
        <p>
          <button type="submit" disabled={a.busy || waitingForCaptcha}>
            {texts.signIn.submit}
          </button>
        </p>
      </form>

      <Messages error={a.error} info={a.info} />
      {unverified && <ResendVerification email={unverified} next={next} captchaToken={token} onUsed={renew} />}

      <p>
        {texts.signIn.noAccount} <Link to={`/auth/sign-up?next=${encodeURIComponent(next)}`}>{texts.signIn.createOne}</Link>
      </p>
      {config.email && (
        <p>
          <Link to="/auth/forgot-password">{texts.signIn.forgotPassword}</Link>
        </p>
      )}
    </main>
  )
}
