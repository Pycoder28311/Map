import { emailSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import TextField from '../../components/ui/fields/TextField'
import { SendAgain, SUBMIT_GAP } from '../../features/auth/AuthParts'
import { useCaptcha } from '../../features/auth/useCaptcha'
import { useNext } from '../../features/auth/useNext'
import { appConfig as config } from '../../lib/app-config'
import { authClient, captchaHeaders } from '../../lib/auth-client'
import { texts } from '../../lib/texts'
import { appUrl } from '../../lib/urls'
import { useLoading } from '../../components/ui/loading/Loading'
import { useAction } from '../../lib/use-action'

/** /auth/forgot-password — BackendFormat's (docs/plans/52): emails a reset link (only when email is configured). The arrow goes from "sent" back to the email */
export default function ForgotPassword() {
  const navigate = useNavigate()
  const { withNext } = useNext()
  const a = useAction()
  useLoading(a.busy)
  const captcha = useCaptcha()
  const [email, setEmail] = useState('')
  /** The address the link was sent to */
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function send(to: string, success?: string) {
    const err = await a.run(
      () =>
        authClient.requestPasswordReset({
          email: to,
          // the emailed link opens this page with ?token=… (on the desktop: the website's, email links open in the browser)
          redirectTo: appUrl('/auth/reset-password'),
          fetchOptions: captchaHeaders(captcha.token),
        }),
      success,
    )
    captcha.renew()
    if (!err) setSentTo(to)
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(email)
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    await send(parsed.data)
  }

  function onBack() {
    if (!sentTo) return navigate(withNext('/auth/alternatives'))
    setSentTo(null)
    a.setError(null)
    a.setInfo(null)
  }

  return (
    <AuthLayout title={texts.forgotPassword.title} onBack={onBack}>
      {!config.email ? (
        <p className="text-body text-fg-muted">{texts.forgotPassword.unavailable}</p>
      ) : sentTo ? (
        <>
          {/* The same answer whether or not the account exists, so nobody can test which emails are registered */}
          <p className="text-body text-fg-muted">{texts.forgotPassword.sent}</p>
          <Messages error={a.error} info={a.info} />
          <SendAgain label={texts.forgotPassword.sendAgain} onClick={() => void send(sentTo, texts.verifyEmail.sent)} disabled={a.busy || captcha.waiting} />
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-lg">
          <p className="text-small text-fg-muted">{texts.forgotPassword.intro}</p>
          <TextField label={texts.common.email} name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Messages error={a.error} />
          <Button type="submit" className={SUBMIT_GAP} disabled={a.busy || captcha.waiting}>
            {a.busy ? texts.emailCode.sending : texts.forgotPassword.submit}
          </Button>
        </form>
      )}
      {config.email && <Turnstile {...captcha.widget} />}
    </AuthLayout>
  )
}
