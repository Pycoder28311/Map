import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, signUpSchema } from '@backendformat/shared'
import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from '../../components/Messages'
import { ResendVerification } from '../../components/ResendVerification'
import { Turnstile } from '../../components/Turnstile'
import { appConfig as config } from '../../lib/app-config'
import { captchaHeaders, signIn, signUp, useSession } from '../../lib/auth-client'
import { safeNext } from '../../lib/next'
import { useAction } from '../../lib/use-action'
import { texts } from '../../lib/texts'

/**
 * /auth/sign-up — creates the account. EMAIL_VERIFICATION off: signs in right away. On: emails a
 * confirmation link and shows "check your email" (the link signs in).
 */
export default function SignUp() {
  const { refetch } = useSession()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'), '/')
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  const renew = useCallback(() => setResetKey((k) => k + 1), []) // a Turnstile token works once
  /** EMAIL_VERIFICATION on: the address the link was sent to */
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const parsed = signUpSchema.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') })
    if (!parsed.success) return a.setError(parsed.error.issues[0]!.message)
    if (form.get('password') !== form.get('confirm')) return a.setError(texts.signUp.passwordsDiffer)
    const err = await a.run(() => signUp.email({ ...parsed.data, callbackURL: next, fetchOptions: captchaHeaders(token) }))
    renew()
    if (err) return
    if (config.emailVerification) return setSentTo(parsed.data.email) // signed in by the emailed link
    await refetch() // reload the session, or the next page would still see "signed out"
    navigate(next, { replace: true })
  }

  if (sentTo) {
    return (
      <main>
        <h1>{texts.verifyEmail.checkTitle}</h1>
        <p>
          {texts.verifyEmail.sentTo} <b>{sentTo}</b>. {texts.verifyEmail.openIt}
        </p>
        <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
        <ResendVerification email={sentTo} next={next} captchaToken={token} onUsed={renew} />
      </main>
    )
  }

  async function onGoogle() {
    await a.run(() =>
      signIn.social({ provider: 'google', callbackURL: next, errorCallbackURL: '/auth/sign-in', fetchOptions: captchaHeaders(token) }),
    )
    renew()
  }

  return (
    <main>
      <p>
        <Link to="/">{texts.common.home}</Link>
      </p>
      <h1>{texts.signUp.title}</h1>
      {/* the bot check, shared by Google and the form below */}
      <Turnstile siteKey={config.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />

      {config.google && (
        <p>
          <button type="button" disabled={a.busy || (!!config.turnstileSiteKey && !token)} onClick={onGoogle}>
            {texts.signIn.withGoogle}
          </button>
        </p>
      )}

      <form onSubmit={onSubmit}>
        <p>
          <label>
            {texts.common.name} <input name="name" autoComplete="name" required maxLength={NAME_MAX} />
          </label>
        </p>
        <p>
          <label>
            {texts.common.email} <input name="email" type="email" autoComplete="email" required />
          </label>
        </p>
        <p>
          <label>
            {texts.signUp.passwordHint}{' '}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              required
            />
          </label>
        </p>
        <p>
          <label>
            {texts.signUp.repeatPassword} <input name="confirm" type="password" autoComplete="new-password" required />
          </label>
        </p>
        <p>
          <button type="submit" disabled={a.busy || (!!config.turnstileSiteKey && !token)}>
            {texts.signUp.submit}
          </button>
        </p>
      </form>

      <Messages error={a.error} info={a.info} />
      <p>
        {texts.signUp.haveAccount} <Link to={`/auth/sign-in?next=${encodeURIComponent(next)}`}>{texts.common.signIn}</Link>
      </p>
    </main>
  )
}
