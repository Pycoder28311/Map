import { signInSchema, emailSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { safeNext } from '../lib/next'
import { Turnstile } from '../components/Turnstile'
import { Alert, Button, Field, Page } from '../components/ui'
import { usePublicConfig } from '../lib/api'
import { authClient, captchaHeaders, errorMessage, signIn, useSession } from '../lib/auth-client'

export default function SignIn() {
  const { data: config } = usePublicConfig()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { refetch } = useSession()
  const next = safeNext(params.get('next'))
  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(params.get('error') ? 'Sign-in failed. Please try again.' : null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  const needsCaptcha = !!config?.turnstileSiteKey
  // Reload the session before leaving, or the next page would still see "signed out" and bounce back
  const done = async () => {
    await refetch()
    navigate(next, { replace: true })
  }

  async function run(fn: () => Promise<{ error: { code?: string; message?: string; status?: number } | null }>) {
    setBusy(true)
    setError(null)
    setInfo(null)
    const { error } = await fn()
    setBusy(false)
    setResetKey((k) => k + 1) // a Turnstile token works once
    return error
  }

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    const err = await run(() => signIn.email({ ...parsed.data, fetchOptions: captchaHeaders(token) }))
    if (!err) return done()
    if (err.code === 'EMAIL_NOT_VERIFIED') return setInfo('Please confirm your email first. We just sent you a new link.')
    setError(errorMessage(err))
  }

  async function onSendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(new FormData(e.currentTarget).get('email'))
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    const err = await run(() =>
      authClient.emailOtp.sendVerificationOtp({ email: parsed.data, type: 'sign-in', fetchOptions: captchaHeaders(token) }),
    )
    if (err) return setError(errorMessage(err))
    setCodeSentTo(parsed.data)
    setInfo('If an account exists for this email, we sent it a 6-digit code.')
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const otp = String(new FormData(e.currentTarget).get('otp')).trim()
    const err = await run(() => signIn.emailOtp({ email: codeSentTo!, otp }))
    if (!err) return done()
    setError(errorMessage(err))
  }

  if (!config) return <Page title="Sign in">Loading…</Page>

  return (
    <Page title="Sign in">
      {config.google && (
        <Button
          secondary
          className="w-full"
          onClick={() => signIn.social({ provider: 'google', callbackURL: next, errorCallbackURL: '/sign-in?error=google' })}
        >
          Continue with Google
        </Button>
      )}

      {config.email && (
        <div className="flex gap-4 text-sm">
          <button className={mode === 'password' ? 'font-semibold underline' : ''} onClick={() => setMode('password')}>
            Password
          </button>
          <button className={mode === 'code' ? 'font-semibold underline' : ''} onClick={() => setMode('code')}>
            Email me a code
          </button>
        </div>
      )}

      {mode === 'password' ? (
        <form onSubmit={onPassword} className="space-y-3">
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <Button type="submit" disabled={busy || (needsCaptcha && !token)} className="w-full">
            Sign in
          </Button>
        </form>
      ) : !codeSentTo ? (
        <form onSubmit={onSendCode} className="space-y-3">
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <Button type="submit" disabled={busy || (needsCaptcha && !token)} className="w-full">
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={onCode} className="space-y-3">
          <Field label="6-digit code" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
          <Button type="submit" disabled={busy} className="w-full">
            Sign in
          </Button>
          <button type="button" className="text-sm underline" onClick={() => setCodeSentTo(null)}>
            Use another email / send a new code
          </button>
        </form>
      )}

      <Alert>{error}</Alert>
      <Alert kind="info">{info}</Alert>

      <div className="space-y-1 text-sm">
        <p>
          No account? <Link to="/sign-up" className="underline">Create one</Link>
        </p>
        {config.email && (
          <p>
            <Link to="/forgot-password" className="underline">Forgot your password?</Link>
          </p>
        )}
      </div>
    </Page>
  )
}
