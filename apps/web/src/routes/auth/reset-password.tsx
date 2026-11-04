import { passwordSchema } from '@backendformat/shared'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { authClient } from '../../lib/auth-client'
import { useAction } from '../../lib/use-action'

/** /auth/reset-password — opened from the reset email: ?token=… (or ?error=INVALID_TOKEN) */
export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token')
  const a = useAction()
  const [done, setDone] = useState(false)

  if (!token || params.get('error'))
    return (
      <main>
        <h1>Reset password</h1>
        <p>This link is invalid or has expired.</p>
        <p>
          <Link to="/auth/forgot-password">Get a new link</Link>
        </p>
      </main>
    )

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = passwordSchema.safeParse(form.get('password'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError('The passwords do not match')
    const err = await a.run(() => authClient.resetPassword({ newPassword: parsed.data, token: token! }))
    if (!err) setDone(true)
  }

  return (
    <main>
      <h1>Choose a new password</h1>
      {done ? (
        <>
          <p>Your password was changed and every device was signed out.</p>
          <p>
            <Link to="/auth/sign-in">Sign in</Link>
          </p>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <p>
            <label>
              New password <input name="password" type="password" autoComplete="new-password" required />
            </label>
          </p>
          <p>
            <label>
              Repeat new password <input name="confirm" type="password" autoComplete="new-password" required />
            </label>
          </p>
          <p>
            <button type="submit" disabled={a.busy}>
              Save new password
            </button>
          </p>
        </form>
      )}
      <Messages error={a.error} />
    </main>
  )
}
