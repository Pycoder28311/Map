import { signInSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import PasswordField from '../../components/ui/fields/PasswordField'
import TextField from '../../components/ui/fields/TextField'
import { FootLink, SUBMIT_GAP } from '../../features/auth/AuthParts'
import { useCaptcha } from '../../features/auth/useCaptcha'
import { useNext } from '../../features/auth/useNext'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, useSession } from '../../lib/auth-client'
import { isDesktop } from '../../lib/platform'
import { texts } from '../../lib/texts'
import { useLoading } from '../../components/ui/loading/Loading'
import { urlErrorMessage, useAction } from '../../lib/use-action'

/**
 * /auth/sign-in — BackendFormat's (docs/plans/52), with Map's layout: email and password. Every other way in (email code, a new
 * password, passkey, Google) is on /auth/alternatives, behind "Forgot password?"
 */
export default function SignIn() {
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { next, withNext } = useNext()
  const a = useAction()
  useLoading(a.busy)
  const captcha = useCaptcha()
  /** EMAIL_VERIFICATION on: an account that hasn't opened its confirmation link yet */
  const [unverified, setUnverified] = useState<string | null>(null)
  // The desktop app has no passkeys and no Google: without email it has no other way in
  const alternatives = config.email || !isDesktop

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signInSchema.safeParse({ email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const err = await a.run(() => signIn.email({ ...parsed.data, fetchOptions: captchaHeaders(captcha.token) }))
    captcha.renew()
    setUnverified(err?.code === 'EMAIL_NOT_VERIFIED' ? parsed.data.email : null)
    if (err) return
    await refetch() // reload the session, or the next page would still see "signed out"
    navigate(next, { replace: true })
  }

  return (
    <AuthLayout title={texts.signIn.title}>
      <Messages error={urlErrorMessage(params.get('error'))} />
      <form onSubmit={onSubmit} className="flex flex-col gap-lg">
        <TextField label={texts.common.email} name="email" type="email" autoComplete="email" required />
        <PasswordField label={texts.common.password} name="password" autoComplete="current-password" required />
        <Turnstile {...captcha.widget} />
        <Messages error={a.error} info={a.info} />
        <Button type="submit" className={SUBMIT_GAP} disabled={a.busy || captcha.waiting}>
          {a.busy ? texts.signIn.signingIn : texts.signIn.submit}
        </Button>
      </form>
      {unverified && <ResendVerification email={unverified} next={next} captchaToken={captcha.token} onUsed={captcha.renew} />}

      <div className="flex flex-col gap-base">
        {alternatives && <FootLink to={withNext('/auth/alternatives')}>{texts.signIn.forgotPassword}</FootLink>}
        <FootLink question={texts.signIn.noAccount} to={withNext('/auth/sign-up')}>
          {texts.signIn.createOne}
        </FootLink>
      </div>
    </AuthLayout>
  )
}
