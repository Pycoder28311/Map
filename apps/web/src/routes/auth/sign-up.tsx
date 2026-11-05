import { signUpSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { Turnstile } from '../../components/Turnstile'
import { usePublicConfig } from '../../lib/api'
import { captchaHeaders, signIn, signUp, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { useAction } from '../../lib/use-action'

/** /auth/sign-up — creates the account and signs in right away (no confirmation email) */
export default function SignUp() {
  const { data: config } = usePublicConfig()
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/')
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])

  if (!config) return <p>Loading…</p>

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signUpSchema.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError('The passwords do not match')
    const err = await a.run(() => signUp.email({ ...parsed.data, fetchOptions: captchaHeaders(token) }))
    setResetKey((k) => k + 1)
    if (err) return
    await refetch() // reload the session, or the next page would still see "signed out"
    navigate(next, { replace: true })
  }

  return (
    <main>
      <p>
        <Link to="/">Home</Link>
      </p>
      <h1>Create account</h1>

      {config.google && (
        <p>
          <button
            type="button"
            disabled={a.busy}
            onClick={() =>
              a.run(() =>
                signIn.social({ provider: 'google', callbackURL: next, errorCallbackURL: '/auth/sign-in' }),
              )
            }
          >
            Continue with Google
          </button>
        </p>
      )}

      <form onSubmit={onSubmit}>
        <p>
          <label>
            Name <input name="name" autoComplete="name" required maxLength={60} />
          </label>
        </p>
        <p>
          <label>
            Email <input name="email" type="email" autoComplete="email" required />
          </label>
        </p>
        <p>
          <label>
            Password ({config.password.min}+ characters){' '}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={config.password.min}
              maxLength={config.password.max}
              required
            />
          </label>
        </p>
        <p>
          <label>
            Repeat password <input name="confirm" type="password" autoComplete="new-password" required />
          </label>
        </p>
        <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
        <p>
          <button type="submit" disabled={a.busy || (!!config.turnstileSiteKey && !token)}>
            Create account
          </button>
        </p>
      </form>

      <Messages error={a.error} info={a.info} />
      <p>
        Have an account? <Link to={`/auth/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </p>
    </main>
  )
}
