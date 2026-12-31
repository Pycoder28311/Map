import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, signUpSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { GoogleIcon } from '../../components/ui/icons/icons'
import { useNavigate } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import PasswordField from '../../components/ui/fields/PasswordField'
import TextField from '../../components/ui/fields/TextField'
import { FootLink, OrDivider, SUBMIT_GAP } from '../../features/auth/AuthParts'
import { useCaptcha } from '../../features/auth/useCaptcha'
import { useNext } from '../../features/auth/useNext'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, signUp, useSession } from '../../lib/auth-client'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { useLoading } from '../../components/ui/loading/Loading'
import { useAction } from '../../lib/use-action'

/**
 * /auth/sign-up — BackendFormat's (docs/plans/52): creates the account. EMAIL_VERIFICATION off: signs in right away. On: emails a
 * confirmation link and shows "check your email" (the link signs in; on the desktop it opens the website)
 */
export default function SignUp() {
  const { refetch } = useSession()
  const navigate = useNavigate()
  const { next, withNext } = useNext()
  const a = useAction()
  useLoading(a.busy)
  const captcha = useCaptcha()
  /** EMAIL_VERIFICATION on: the address the link was sent to */
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signUpSchema.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError(texts.signUp.passwordsDiffer)
    const err = await a.run(() => signUp.email({ ...parsed.data, callbackURL: appUrl(next), fetchOptions: captchaHeaders(captcha.token) }))
    captcha.renew()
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
        <Turnstile {...captcha.widget} />
        <ResendVerification email={sentTo} next={appUrl(next)} captchaToken={captcha.token} onUsed={captcha.renew} />
        <FootLink to={withNext('/auth/sign-in')}>{texts.common.backToSignIn}</FootLink>
      </AuthLayout>
    )
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({ provider: 'google', callbackURL: appUrl(next), errorCallbackURL: appUrl('/auth/sign-in'), fetchOptions: captchaHeaders(captcha.token) }),
    )
    captcha.renew()
  }

  return (
    <AuthLayout title={texts.signUp.title}>
      <form onSubmit={onSubmit} className="flex flex-col gap-lg">
        <TextField label={texts.common.name} name="name" autoComplete="name" required maxLength={NAME_MAX} />
        <TextField label={texts.common.email} name="email" type="email" autoComplete="email" required />
        <PasswordField
          label={texts.signUp.passwordHint}
          name="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          required
        />
        <PasswordField label={texts.signUp.repeatPassword} name="confirm" autoComplete="new-password" required />
        <Turnstile {...captcha.widget} />
        <Messages error={a.error} info={a.info} />
        <Button type="submit" className={SUBMIT_GAP} disabled={a.busy || captcha.waiting}>
          {texts.signUp.submit}
        </Button>
      </form>

      {config.google && !isDesktop && (
        <>
          <OrDivider />
          <Button tone="gray" icon={GoogleIcon} disabled={a.busy || captcha.waiting} onClick={onGoogle}>
            {texts.signIn.withGoogle}
          </Button>
        </>
      )}

      <FootLink question={texts.signUp.haveAccount} to={withNext('/auth/sign-in')}>
        {texts.signIn.title}
      </FootLink>
    </AuthLayout>
  )
}
