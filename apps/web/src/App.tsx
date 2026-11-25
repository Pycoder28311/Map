import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from './components/Messages'
import { signOut, useSession } from './lib/auth-client'
import { urlErrorMessage } from './lib/use-action'

/** Homepage: who is signed in, or a sign-in button */
export default function App() {
  const { data: session, isPending } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // a failed link (e.g. an expired one) comes back here with ?error=…
  const urlError = urlErrorMessage(params.get('error'))

  if (isPending) return <p>Loading…</p>

  return (
    <main>
      <h1>BackendFormat</h1>
      <Messages error={urlError} />
      {session ? (
        <>
          <p>
            You are logged in as <b>{session.user.email}</b>
          </p>
          <p>
            <Link to="/auth/account">Your account</Link>
          </p>
          <p>
            <Link to="/demo">Demo: notes, projects and tags</Link>
          </p>
          {session.user.role === 'admin' && (
            <p>
              <Link to="/admin/demo-announcements">Admin: announcements (demo)</Link>
            </p>
          )}
          <p>
            <button type="button" onClick={() => signOut()}>
              Sign out
            </button>
          </p>
        </>
      ) : (
        <p>
          <button type="button" onClick={() => navigate('/auth/sign-in')}>
            Sign in
          </button>
        </p>
      )}
    </main>
  )
}
