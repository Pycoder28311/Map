import { useCallback, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAdminStatus } from '../lib/admin-status'
import { appConfig } from '../lib/app-config'
import { useSession } from '../lib/auth-client'
import { signInWithPasskey } from '../lib/passkeys'
import { useAction } from '../lib/use-action'
import { ErrorPage } from './ErrorPage'
import { Messages } from './Messages'
import { Turnstile } from './Turnstile'
import { texts } from '../lib/texts'

/**
 * Wrap every admin page in this. Shows `children` only to an ACTIVE admin (admin role + passkey
 * sign-in from the last 12 hours: lib/admin-status.ts, the server's own rule):
 *  - signed out → the sign-in page (then back here);
 *  - signed in but not an admin → "Page not found", like the API's 404 for /api/admin/*;
 *  - an admin without a recent passkey sign-in → asks for the passkey.
 * Display only: every admin request is checked again on the server.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data: session } = useSession()
  const { isPending, isAdmin, adminActive } = useAdminStatus()
  const location = useLocation()
  if (isPending) return <p>{texts.common.loading}</p>
  if (!session) return <Navigate to={`/auth/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (!isAdmin) return <ErrorPage status={404} />
  if (!adminActive) return <PasskeyStepUp />
  return <>{children}</>
}

/** An admin signed in some other way (or more than 12 hours ago): sign in again with a passkey */
function PasskeyStepUp() {
  const { refetch } = useSession()
  const a = useAction()
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const onToken = useCallback((t: string | null) => setToken(t), [])
  async function onPasskey() {
    const err = await a.run(() => signInWithPasskey(token))
    setResetKey((k) => k + 1) // a Turnstile token works once
    if (err) return
    await refetch() // the passkey sign-in made a new session: adminActive comes from it
  }
  return (
    <main>
      <h1>{texts.admin.title}</h1>
      <p>{texts.admin.needsPasskey}</p>
      <Turnstile siteKey={appConfig.turnstileSiteKey} onToken={onToken} resetKey={resetKey} />
      <p>
        <button type="button" onClick={onPasskey} disabled={a.busy || (!!appConfig.turnstileSiteKey && !token)}>
          {texts.admin.signInWithPasskey}
        </button>
      </p>
      <p>
        {texts.admin.noPasskeyYet} <Link to="/auth/account">{texts.admin.accountPage}</Link>
        {texts.admin.thenSignIn}
      </p>
      <Messages error={a.error} info={a.info} />
    </main>
  )
}
