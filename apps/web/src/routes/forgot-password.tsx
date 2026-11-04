import { emailSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Turnstile } from '../components/Turnstile'
import { Alert, Button, Field, Page } from '../components/ui'
import { usePublicConfig } from '../lib/api'
import { authClient, captchaHeaders, errorMessage } from '../lib/auth-client'

export default function ForgotPassword() {
  const { data: config } = usePublicConfig()
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = emailSchema.safeParse(new FormData(e.currentTarget).get('email'))
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    setBusy(true)
    setError(null)
    const { error } = await authClient.requestPasswordReset({
      email: parsed.data,
      redirectTo: '/reset-password',
      fetchOptions: captchaHeaders(token),
    })
    setBusy(false)
    setResetKey((k) => k + 1)
    if (error) return setError(errorMessage(error))
    setSent(true)
  }

  if (!config) return <Page title="Reset password">Loading…</Page>
  if (!config.email) return <Page title="Reset password">Password reset isn't available yet.</Page>

  return (
    <Page title="Reset password">
      {sent ? (
        // The same answer whether or not the account exists, so nobody can test which emails are registered
        <p>If an account exists for this email, we sent it a link to choose a new password. It is valid for 1 hour.</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
          <Button type="submit" disabled={busy || (!!config.turnstileSiteKey && !token)} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <Alert>{error}</Alert>
      <Link to="/sign-in" className="text-sm underline">Back to sign in</Link>
    </Page>
  )
}
