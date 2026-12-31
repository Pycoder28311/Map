import { emailSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import Button from '../../components/ui/buttons/Button'
import CodeField from '../../components/ui/fields/CodeField'
import TextField from '../../components/ui/fields/TextField'
import { SendAgain, SUBMIT_GAP } from '../../features/auth/AuthParts'
import { codeFlowPass } from '../../features/auth/codeFlow'
import { useCaptcha } from '../../features/auth/useCaptcha'
import { useNext } from '../../features/auth/useNext'
import { appConfig as config } from '../../lib/app-config'
import { authClient, captchaHeaders, useSession } from '../../lib/auth-client'
import { texts } from '../../lib/texts'
import { useLoading } from '../../components/ui/loading/Loading'
import { useAction } from '../../lib/use-action'

/** Digits of the emailed code (Better Auth's emailOTP default) */
const CODE_LENGTH = 6

/** /auth/email-code — Map's (EMAIL_CODES): emails a 6-digit code, then signs in with it. The arrow goes from the code back to the email */
export default function EmailCode() {
  const { refetch } = useSession()
  const navigate = useNavigate()
  const { next, withNext } = useNext()
  const a = useAction()
  useLoading(a.busy)
  const captcha = useCaptcha()
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  /** Login was pressed: a light goes along the digits, at least one pass */
  const [flowing, setFlowing] = useState(false)
  /** The address the code was sent to: the page then asks for the code */
  const [sentTo, setSentTo] = useState<string | null>(null)

  // The same answer whether or not the account exists, so nobody can test which emails are registered
  async function send(to: string, success?: string) {
    const err = await a.run(
      () => authClient.emailOtp.sendVerificationOtp({ email: to, type: 'sign-in', fetchOptions: captchaHeaders(captcha.token) }),
      success,
    )
    captcha.renew()
    if (!err) setSentTo(to)
  }

  async function onEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(email)
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    await send(parsed.data)
  }

  async function onCode(e: FormEvent<HTMLFormElement>, to: string) {
    e.preventDefault()
    setFlowing(true)
    const pass = codeFlowPass()
    const err = await a.run(() => authClient.signIn.emailOtp({ email: to, otp }))
    if (!err) await refetch() // reload the session, or the next page would still see "signed out"
    await pass
    setFlowing(false)
    if (err) return
    navigate(next, { replace: true })
  }

  function onBack() {
    if (!sentTo) return navigate(withNext('/auth/alternatives'))
    setSentTo(null)
    setOtp('')
    a.setError(null)
    a.setInfo(null)
  }

  return (
    <AuthLayout title={texts.emailCode.title} onBack={onBack}>
      {!config.emailCodes ? (
        <p className="text-body text-fg-muted">{texts.emailCode.unavailable}</p>
      ) : sentTo ? (
        <>
          <p className="text-body text-fg-muted">{texts.emailCode.sent(sentTo)}</p>
          <form onSubmit={(e) => onCode(e, sentTo)} className="flex flex-col gap-lg">
            <CodeField label={texts.emailCode.code} length={CODE_LENGTH} onChange={setOtp} flowing={flowing} autoFocus />
            <Messages error={a.error} info={a.info} />
            <Button type="submit" className={SUBMIT_GAP} disabled={a.busy || flowing || otp.length < CODE_LENGTH}>
              {texts.signIn.submit}
            </Button>
          </form>
          <SendAgain label={texts.emailCode.sendAgain} onClick={() => void send(sentTo, texts.verifyEmail.sent)} disabled={a.busy || captcha.waiting} />
        </>
      ) : (
        <form onSubmit={onEmail} className="flex flex-col gap-lg">
          <TextField label={texts.common.email} name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Messages error={a.error} />
          <Button type="submit" disabled={a.busy || captcha.waiting}>
            {a.busy ? texts.emailCode.sending : texts.emailCode.send}
          </Button>
        </form>
      )}
      {config.emailCodes && <Turnstile {...captcha.widget} />}
    </AuthLayout>
  )
}
