import { passwordSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import AuthLayout from '../../components/layout/AuthLayout'
import { Messages } from '../../components/Messages'
import Button from '../../components/ui/buttons/Button'
import TextField from '../../components/ui/fields/TextField'
import HoverLink from '../../components/ui/links/HoverLink'
import { authClient } from '../../lib/auth-client'
import { texts } from '../../lib/texts'
import { useAction } from '../../lib/use-action'

/** /auth/reset-password — BackendFormat's (docs/plans/52), opened from the reset email: ?token=… (or ?error=INVALID_TOKEN) */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const a = useAction()
  const [done, setDone] = useState(false)

  if (!token || params.get('error'))
    return (
      <AuthLayout title={texts.resetPassword.title}>
        <p className="text-body text-fg-muted">{texts.resetPassword.invalidLink}</p>
        <HoverLink to="/auth/forgot-password">{texts.resetPassword.getNewLink}</HoverLink>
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
    <AuthLayout title={texts.resetPassword.newTitle}>
      {done ? (
        <>
          <p className="text-body text-fg-muted">{texts.resetPassword.done}</p>
          <HoverLink to="/auth/sign-in">{texts.common.signIn}</HoverLink>
        </>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <TextField label={texts.resetPassword.newPassword} name="password" type="password" autoComplete="new-password" required />
          <TextField label={texts.resetPassword.repeatNewPassword} name="confirm" type="password" autoComplete="new-password" required />
          <Messages error={a.error} />
          <Button type="submit" disabled={a.busy}>
            {texts.resetPassword.submit}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
