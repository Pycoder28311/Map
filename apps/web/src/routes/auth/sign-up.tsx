import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, signUpSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { GoogleIcon } from '../../components/ui/icons/icons'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import TextField from '../../components/ui/fields/TextField'
import HoverLink from '../../components/ui/links/HoverLink'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, signUp, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { useAction } from '../../lib/use-action'

/**
 * /auth/sign-up — BackendFormat's (docs/plans/52): creates the account. EMAIL_VERIFICATION off: signs in right away. On: emails a
 * confirmation link and shows "check your email" (the link signs in; on the desktop it opens the website)
 */
export default function SignUp() {
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/dashboard')
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const renew = useCallback(() => setResetKey((k) => k + 1), []) // a Turnstile token works once
  /** EMAIL_VERIFICATION on: the address the link was sent to */
  const [sentTo, setSentTo] = useState<string | null>(null)
  const waitingForCaptcha = !!config.turnstileSiteKey && !token

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signUpSchema.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError(texts.signUp.passwordsDiffer)
    const err = await a.run(() => signUp.email({ ...parsed.data, callbackURL: appUrl(next), fetchOptions: captchaHeaders(token) }))
    renew()
    if (err) return
    if (config.emailVerification) return setSentTo(parsed.data.email) // signed in by the emailed link
    await refetch() // reload the session, or the next page would still see "signed out"
    navigate(next, { replace: true })
  }

  if (sentTo) {
    return (
      <AuthLayout title={texts.verifyEmail.checkTitle}>
        <p className="text-body text-fg-muted">
          {texts.verifyEmail.sentTo} <b className="text-fg">{sentTo}</b>. {texts.verifyEmail.openIt}
        </p>
        <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
        <ResendVerification email={sentTo} next={appUrl(next)} captchaToken={token} onUsed={renew} />
        <HoverLink to={`/auth/sign-in?next=${encodeURIComponent(next)}`}>{texts.common.backToSignIn}</HoverLink>
      </AuthLayout>
    )
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({ provider: 'google', callbackURL: appUrl(next), errorCallbackURL: appUrl('/auth/sign-in'), fetchOptions: captchaHeaders(token) }),
    )
    renew()
  }

  return (
    <AuthLayout title={texts.signUp.title}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <TextField label={texts.common.name} name="name" autoComplete="name" required maxLength={NAME_MAX} />
        <TextField label={texts.common.email} name="email" type="email" autoComplete="email" required />
        <TextField
          label={texts.signUp.passwordHint}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          required
        />
        <TextField label={texts.signUp.repeatPassword} name="confirm" type="password" autoComplete="new-password" required />
        <Messages error={a.error} info={a.info} />
        <Button type="submit" disabled={a.busy || waitingForCaptcha}>
          {texts.signUp.submit}
        </Button>
      </form>

      {/* the bot check, shared by Google and the form */}
      <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />

      {config.google && !isDesktop && (
        <Button variant="underline" icon={GoogleIcon} disabled={a.busy || waitingForCaptcha} onClick={onGoogle}>
          {texts.signIn.withGoogle}
        </Button>
      )}

      <HoverLink to={`/auth/sign-in?next=${encodeURIComponent(next)}`}>
        {texts.signUp.haveAccount} {texts.common.signIn}
      </HoverLink>
    </AuthLayout>
  )
}
