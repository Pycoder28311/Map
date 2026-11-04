import { emailSchema, signInSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import { usePublicConfig } from '../../lib/api'
import { authClient, captchaHeaders, signIn, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { urlErrorMessage, useAction } from '../../lib/use-action'

/** /auth/sign-in — password, "email me a code" (when email is on) and Google (when configured) */
export default function SignIn() {
  const { data: config } = usePublicConfig()
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/')
  const a = useAction()
  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [codeEmail, setCodeEmail] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const urlError = urlErrorMessage(params.get('error'))

  if (!config) return <p>Loading…</p>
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
    const err = await a.run(() =>
      // callbackURL: where the confirmation link (re-sent to unverified accounts) leads
      signIn.email({ ...parsed.data, callbackURL: '/', fetchOptions: captchaHeaders(token) }),
    )
    setResetKey((k) => k + 1) // a Turnstile token works once
    if (!err) return done()
    if (err.code === 'EMAIL_NOT_VERIFIED') {
      a.setError(null)
      a.setInfo('Please confirm your email first. We just sent you a new confirmation link.')
    }
  }

  async function onSendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(new FormData(e.currentTarget).get('email'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const err = await a.run(() =>
      authClient.emailOtp.sendVerificationOtp({ email: parsed.data, type: 'sign-in', fetchOptions: captchaHeaders(token) }),
    )
    setResetKey((k) => k + 1)
    if (err) return
    setCodeEmail(parsed.data)
    // Same answer whether or not the account exists
    a.setInfo('If an account exists for this email, we sent it a 6-digit code. It expires in 10 minutes.')
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const otp = String(new FormData(e.currentTarget).get('otp')).trim()
    const err = await a.run(() => signIn.emailOtp({ email: codeEmail!, otp }))
    if (!err) return done()
  }

  function onGoogle() {
    a.run(() =>
      signIn.social({
        provider: 'google',
        callbackURL: next,
        errorCallbackURL: `/auth/sign-in?next=${encodeURIComponent(next)}`,
      }),
    )
  }

  return (
    <main>
      <p>
        <Link to="/">Home</Link>
      </p>
      <h1>Sign in</h1>
      <Messages error={urlError} />

      {config.google && (
        <p>
          <button type="button" onClick={onGoogle} disabled={a.busy}>
            Continue with Google
          </button>
        </p>
      )}

      {config.email && (
        <p>
          <button type="button" onClick={() => setMode('password')} disabled={mode === 'password'}>
            Use password
          </button>{' '}
          <button type="button" onClick={() => setMode('code')} disabled={mode === 'code'}>
            Email me a code
          </button>
        </p>
      )}

      {mode === 'password' && (
        <form onSubmit={onPassword}>
          <p>
            <label>
              Email <input name="email" type="email" autoComplete="email" required />
            </label>
          </p>
          <p>
            <label>
              Password <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </p>
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <p>
            <button type="submit" disabled={a.busy || waitingForCaptcha}>
              Sign in
            </button>
          </p>
        </form>
      )}

      {mode === 'code' && !codeEmail && (
        <form onSubmit={onSendCode}>
          <p>
            <label>
              Email <input name="email" type="email" autoComplete="email" required />
            </label>
          </p>
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <p>
            <button type="submit" disabled={a.busy || waitingForCaptcha}>
              Send code
            </button>
          </p>
        </form>
      )}

      {mode === 'code' && codeEmail && (
        <form onSubmit={onCode}>
          <p>Code sent to {codeEmail}</p>
          <p>
            <label>
              6-digit code{' '}
              <input name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
            </label>
          </p>
          <p>
            <button type="submit" disabled={a.busy}>
              Sign in
            </button>{' '}
            <button type="button" onClick={() => setCodeEmail(null)}>
              Send a new code
            </button>
          </p>
        </form>
      )}

      <Messages error={a.error} info={a.info} />

      <p>
        No account? <Link to={`/auth/sign-up?next=${encodeURIComponent(next)}`}>Create one</Link>
      </p>
      {config.email && (
        <p>
          <Link to="/auth/forgot-password">Forgot your password?</Link>
        </p>
      )}
    </main>
  )
}
