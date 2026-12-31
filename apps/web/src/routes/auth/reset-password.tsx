import { passwordSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import Button from '../../components/ui/buttons/Button'
import ButtonLink from '../../components/ui/buttons/ButtonLink'
import PasswordField from '../../components/ui/fields/PasswordField'
import { SUBMIT_GAP } from '../../features/auth/AuthParts'
import { authClient } from '../../lib/auth-client'
import { texts } from '../../lib/texts'
import { useLoading } from '../../components/ui/loading/Loading'
import { useAction } from '../../lib/use-action'

/** /auth/reset-password — BackendFormat's (docs/plans/52), opened from the reset email: ?token=… (or ?error=INVALID_TOKEN) */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const navigate = useNavigate()
  const a = useAction()
  useLoading(a.busy)
  const toLogin = () => navigate('/auth/sign-in')
  const [done, setDone] = useState(false)

  if (!token || params.get('error'))
    return (
      <AuthLayout title={texts.resetPassword.title} onBack={toLogin}>
        <p className="text-body text-fg-muted">{texts.resetPassword.invalidLink}</p>
        <ButtonLink tone="gray" to="/auth/forgot-password">
          {texts.resetPassword.getNewLink}
        </ButtonLink>
      </AuthLayout>
    )

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = passwordSchema.safeParse(form.get('password'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError(texts.signUp.passwordsDiffer)
    const err = await a.run(() => authClient.resetPassword({ newPassword: parsed.data, token: token! }))
    if (!err) setDone(true)
  }

  return (
    <AuthLayout title={texts.resetPassword.newTitle} onBack={done ? undefined : toLogin}>
      {done ? (
        <>
          <p className="text-body text-fg-muted">{texts.resetPassword.done}</p>
          <ButtonLink to="/auth/sign-in">{texts.signIn.title}</ButtonLink>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-lg">
          <PasswordField label={texts.resetPassword.newPassword} name="password" autoComplete="new-password" required />
          <PasswordField label={texts.resetPassword.repeatNewPassword} name="confirm" autoComplete="new-password" required />
          <Messages error={a.error} />
          <Button type="submit" className={SUBMIT_GAP} disabled={a.busy}>
            {texts.resetPassword.submit}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
