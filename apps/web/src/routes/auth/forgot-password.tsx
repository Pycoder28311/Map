import { emailSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import { appConfig as config } from '../../lib/app-config'
import { authClient, captchaHeaders } from '../../lib/auth-client'
import { useAction } from '../../lib/use-action'
import { texts } from '../../lib/texts'

/** /auth/forgot-password — emails a reset link (only when email is configured) */
export default function ForgotPassword() {
  const a = useAction()
  const [sent, setSent] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  if (!config.email)
    return (
      <main>
        <h1>{texts.forgotPassword.title}</h1>
        <p>{texts.forgotPassword.unavailable}</p>
        <p>
          <Link to="/auth/sign-in">{texts.common.backToSignIn}</Link>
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
        <Link to="/">{texts.common.home}</Link>
      </p>
      <h1>{texts.forgotPassword.title}</h1>
      {sent ? (
        // The same answer whether or not the account exists, so nobody can test which emails are registered
        <p>{texts.forgotPassword.sent}</p>
      ) : (
        <form onSubmit={onSubmit}>
          <p>
            <label>
              {texts.common.email} <input name="email" type="email" autoComplete="email" required />
            </label>
          </p>
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <p>
            <button type="submit" disabled={a.busy || (!!config.turnstileSiteKey && !token)}>
              {texts.forgotPassword.submit}
            </button>
          </p>
        </form>
      )}
      <Messages error={a.error} />
      <p>
        <Link to="/auth/sign-in">{texts.common.backToSignIn}</Link>
      </p>
    </main>
  )
}
