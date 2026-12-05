import { emailSchema, signInSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { FcGoogle } from 'react-icons/fc'
import { LuFingerprint } from 'react-icons/lu'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import TextField from '../../components/ui/fields/TextField'
import HoverLink from '../../components/ui/links/HoverLink'
import { appConfig as config } from '../../lib/app-config'
import { authClient, captchaHeaders, signIn, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { signInWithPasskey } from '../../lib/passkeys'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { urlErrorMessage, useAction } from '../../lib/use-action'

/** The password form, or Map's email code (asking for it, then typing it) */
type Mode = 'password' | 'code-email' | 'code-enter'

/**
 * /auth/sign-in — BackendFormat's (docs/plans/52): passkey, password, Google when configured, and Map's email code when EMAIL_CODES
 * is on. Signing in with the password never sends an email. The desktop app has no passkeys and no Google (its webview: plan 46)
 */
export default function SignIn() {
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/dashboard')
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const urlError = urlErrorMessage(params.get('error'))
  /** EMAIL_VERIFICATION on: an account that hasn't opened its confirmation link yet */
  const [unverified, setUnverified] = useState<string | null>(null)
  const renew = useCallback(() => setResetKey((k) => k + 1), [])
  const [mode, setMode] = useState<Mode>('password')
  const [email, setEmail] = useState('')

  const waitingForCaptcha = !!config.turnstileSiteKey && !token
  const passkeys = !isDesktop
  const google = config.google && !isDesktop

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

  // Map's email code: one request sends it (the same answer whether or not the account exists), the next signs in with it
  async function sendCode(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault()
    const parsed = emailSchema.safeParse(email)
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const err = await a.run(() =>
      authClient.emailOtp.sendVerificationOtp({ email: parsed.data, type: 'sign-in', fetchOptions: captchaHeaders(token) }),
    )
    renew()
    if (!err) setMode('code-enter')
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const otp = String(new FormData(e.currentTarget).get('otp') ?? '').trim()
    const err = await a.run(() => authClient.signIn.emailOtp({ email: email.trim(), otp }))
    if (!err) return done()
  }

  const switchMode = (to: Mode) => {
    setMode(to)
    a.setError(null)
    a.setInfo(null)
  }

  // One Turnstile widget for every way in; a token works once, so it is renewed after each try
  async function onPasskey() {
    const err = await a.run(() => signInWithPasskey(token))
    renew()
    if (!err) return done()
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({
        provider: 'google',
        callbackURL: appUrl(next),
        errorCallbackURL: appUrl(`/auth/sign-in?next=${encodeURIComponent(next)}`),
        fetchOptions: captchaHeaders(token),
      }),
    )
    renew()
  }

  const emailField = (
    <TextField
      label={texts.common.email}
      name="email"
      type="email"
      autoComplete="email"
      value={email}
      onChange={(e) => setEmail(e.target.value)}
      disabled={mode === 'code-enter'}
      required
    />
  )

  return (
    <AuthLayout title={texts.signIn.title}>
      <Messages error={urlError} />

      {mode === 'password' && (
        <form onSubmit={onPassword} className="flex flex-col gap-4">
          {emailField}
          <TextField label={texts.common.password} name="password" type="password" autoComplete="current-password" required />
          {config.email && <HoverLink to="/auth/forgot-password">{texts.signIn.forgotPassword}</HoverLink>}
          <Button type="submit" disabled={a.busy || waitingForCaptcha}>
            {a.busy ? texts.signIn.signingIn : texts.signIn.submit}
          </Button>
          {config.emailCodes && (
            <Button variant="underline" onClick={() => switchMode('code-email')}>
              {texts.signIn.withCode}
            </Button>
          )}
        </form>
      )}

      {mode === 'code-email' && (
        <form onSubmit={sendCode} className="flex flex-col gap-4">
          {emailField}
          <Button type="submit" disabled={a.busy || waitingForCaptcha || !email.trim()}>
            {a.busy ? texts.signIn.sending : texts.signIn.sendCode}
          </Button>
          <Button variant="underline" onClick={() => switchMode('password')}>
            {texts.signIn.usePassword}
          </Button>
        </form>
      )}

      {mode === 'code-enter' && (
        <form onSubmit={onCode} className="flex flex-col gap-4">
          {emailField}
          <p className="text-body text-fg-muted">{texts.signIn.codeSent(email.trim())}</p>
          <TextField label={texts.signIn.code} name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
          <Button type="submit" disabled={a.busy}>
            {a.busy ? texts.signIn.signingIn : texts.signIn.submit}
          </Button>
          <Button variant="underline" onClick={() => void sendCode()} disabled={a.busy || waitingForCaptcha}>
            {texts.signIn.newCode}
          </Button>
          <Button variant="underline" onClick={() => switchMode('password')}>
            {texts.signIn.usePassword}
          </Button>
        </form>
      )}

      <Messages error={a.error} info={a.info} />
      {unverified && <ResendVerification email={unverified} next={next} captchaToken={token} onUsed={renew} />}

      {/* the bot check, shared by every way in on this page */}
      <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />

      {(passkeys || google) && (
        <div className="flex flex-col gap-2">
          {passkeys && (
            <Button variant="underline" icon={LuFingerprint} onClick={onPasskey} disabled={a.busy || waitingForCaptcha}>
              {texts.signIn.withPasskey}
            </Button>
          )}
          {google && (
            <Button variant="underline" icon={FcGoogle} onClick={onGoogle} disabled={a.busy || waitingForCaptcha}>
              {texts.signIn.withGoogle}
            </Button>
          )}
        </div>
      )}

      <HoverLink to={`/auth/sign-up?next=${encodeURIComponent(next)}`}>
        {texts.signIn.noAccount} {texts.signIn.createOne}
      </HoverLink>
    </AuthLayout>
  )
}
