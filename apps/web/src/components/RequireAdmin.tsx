import { useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useMe } from '../lib/api'
import { useSession } from '../lib/auth-client'
import { signInWithPasskey } from '../lib/passkeys'
import { useAction } from '../lib/use-action'
import { Messages } from './Messages'

/**
 * Shows `children` only to an ACTIVE admin (admin role + passkey sign-in from the last 12 hours, as
 * /api/me reports it). Display only: every admin request is checked again on the server.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useSession()
  const me = useMe(!!session)
  const location = useLocation()
  if (isPending) return <p>Loading…</p>
  if (!session) return <Navigate to={`/auth/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (session.user.role !== 'admin') return <NoAccess />
  if (!me.data) return <p>Loading…</p>
  if (me.data.user.role !== 'admin') return <NoAccess />
  if (!me.data.adminActive) return <PasskeyStepUp />
  return <>{children}</>
}

function NoAccess() {
  return (
    <main>
      <p>You don't have access to this page.</p>
      <p>
        <Link to="/">Home</Link>
      </p>
    </main>
  )
}

/** An admin signed in some other way (or more than 12 hours ago): sign in again with a passkey */
function PasskeyStepUp() {
  const queryClient = useQueryClient()
  const { refetch } = useSession()
  const a = useAction()
  async function onPasskey() {
    const err = await a.run(signInWithPasskey)
    if (err) return
    await refetch()
    await queryClient.invalidateQueries({ queryKey: ['me'] })
  }
  return (
    <main>
      <h1>Admin</h1>
      <p>Admin tools need a passkey sign-in from the last 12 hours.</p>
      <p>
        <button type="button" onClick={onPasskey} disabled={a.busy}>
          Sign in with your passkey
        </button>
      </p>
      <p>
        No passkey yet? Add one on <Link to="/auth/account">your account page</Link>, then sign in with it.
      </p>
      <Messages error={a.error} info={a.info} />
    </main>
  )
}
