import { passwordSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { authClient } from '../../lib/auth-client'
import { useAction } from '../../lib/use-action'
import { texts } from '../../lib/texts'

/** /auth/reset-password — opened from the reset email: ?token=… (or ?error=INVALID_TOKEN) */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const a = useAction()
  const [done, setDone] = useState(false)

  if (!token || params.get('error'))
    return (
      <main>
        <h1>{texts.resetPassword.title}</h1>
        <p>{texts.resetPassword.invalidLink}</p>
        <p>
          <Link to="/auth/forgot-password">{texts.resetPassword.getNewLink}</Link>
        </p>
      </main>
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
    <main>
      <h1>{texts.resetPassword.newTitle}</h1>
      {done ? (
        <>
          <p>{texts.resetPassword.done}</p>
          <p>
            <Link to="/auth/sign-in">{texts.common.signIn}</Link>
          </p>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <p>
            <label>
              {texts.resetPassword.newPassword} <input name="password" type="password" autoComplete="new-password" required />
            </label>
          </p>
          <p>
            <label>
              {texts.resetPassword.repeatNewPassword} <input name="confirm" type="password" autoComplete="new-password" required />
            </label>
          </p>
          <p>
            <button type="submit" disabled={a.busy}>
              {texts.resetPassword.submit}
            </button>
          </p>
        </form>
      )}
      <Messages error={a.error} />
    </main>
  )
}
