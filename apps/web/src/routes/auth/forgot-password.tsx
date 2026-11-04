import { emailSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import { usePublicConfig } from '../../lib/api'
import { authClient, captchaHeaders } from '../../lib/auth-client'
import { useAction } from '../../lib/use-action'

/** /auth/forgot-password — emails a reset link (only when email is configured) */
export default function ForgotPassword() {
  const { data: config } = usePublicConfig()
  const a = useAction()
  const [sent, setSent] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  if (!config) return <p>Loading…</p>
  if (!config.email)
    return (
      <main>
        <h1>Reset password</h1>
        <p>Password reset isn't available yet.</p>
        <p>
          <Link to="/auth/sign-in">Back to sign in</Link>
        </p>
      </main>
    )

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(new FormData(e.currentTarget).get('email'))
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    const err = await a.run(() =>
      authClient.requestPasswordReset({
        email: parsed.data,
        redirectTo: '/auth/reset-password', // the emailed link opens this page with ?token=…
        fetchOptions: captchaHeaders(token),
      }),
    )
    setResetKey((k) => k + 1)
    if (!err) setSent(true)
  }

  return (
    <main>
      <p>
        <Link to="/">Home</Link>
      </p>
      <h1>Reset password</h1>
      {sent ? (
        // The same answer whether or not the account exists, so nobody can test which emails are registered
        <p>If an account exists for this email, we sent it a link to choose a new password. It is valid for 1 hour.</p>
      ) : (
        <form onSubmit={onSubmit}>
          <p>
            <label>
              Email <input name="email" type="email" autoComplete="email" required />
            </label>
          </p>
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <p>
            <button type="submit" disabled={a.busy || (!!config.turnstileSiteKey && !token)}>
              Send reset link
            </button>
          </p>
        </form>
      )}
      <Messages error={a.error} />
      <p>
        <Link to="/auth/sign-in">Back to sign in</Link>
      </p>
    </main>
  )
}
