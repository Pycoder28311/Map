import { signUpSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Turnstile } from '../components/Turnstile'
import { Alert, Button, Field, Page } from '../components/ui'
import { usePublicConfig } from '../lib/api'
import { captchaHeaders, errorMessage, signIn, signUp, useSession } from '../lib/auth-client'

export default function SignUp() {
  const { data: config } = usePublicConfig()
  const navigate = useNavigate()
  const { refetch } = useSession()
  const [error, setError] = useState<string | null>(null)
  const [checkInbox, setCheckInbox] = useState(false)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signUpSchema.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return setError('The passwords do not match')
    setBusy(true)
    setError(null)
    const { error } = await signUp.email({ ...parsed.data, callbackURL: '/account', fetchOptions: captchaHeaders(token) })
    setBusy(false)
    setResetKey((k) => k + 1)
    if (error) return setError(errorMessage(error))
    // With email on, the account must be confirmed first; without it the user is signed in already
    if (config?.email) setCheckInbox(true)
    else {
      await refetch() // or /account would still see "signed out" and bounce back
      navigate('/account', { replace: true })
    }
  }

  if (!config) return <Page title="Create account">Loading…</Page>

  if (checkInbox)
    return (
      <Page title="Check your email">
        <p>We sent you a link to confirm your email. Open it to finish creating your account.</p>
        <p className="text-sm">
          Already confirmed? <Link to="/sign-in" className="underline">Sign in</Link>
        </p>
      </Page>
    )

  return (
    <Page title="Create account">
      {config.google && (
        <Button secondary className="w-full" onClick={() => signIn.social({ provider: 'google', callbackURL: '/account' })}>
          Continue with Google
        </Button>
      )}
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Name" name="name" autoComplete="name" required maxLength={60} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label={`Password (${config.password.min}+ characters)`}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={config.password.min}
          maxLength={config.password.max}
          required
        />
        <Field label="Repeat password" name="confirm" type="password" autoComplete="new-password" required />
        <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
        <Button type="submit" disabled={busy || (!!config.turnstileSiteKey && !token)} className="w-full">
          Create account
        </Button>
      </form>
      <Alert>{error}</Alert>
      <p className="text-sm">
        Have an account? <Link to="/sign-in" className="underline">Sign in</Link>
      </p>
    </Page>
  )
}
