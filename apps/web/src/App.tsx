import { Link, useNavigate, useSearchParams } from 'react-router'
import { Messages } from './components/Messages'
import { appConfig } from './lib/app-config'
import { signOut, useSession } from './lib/auth-client'
import { urlErrorMessage } from './lib/use-action'
import { texts } from './lib/texts'

/** Homepage: who is signed in, or a sign-in button */
export default function App() {
  const { data: session, isPending } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // a failed link (e.g. an expired one) comes back here with ?error=…
  const urlError = urlErrorMessage(params.get('error'))

  if (isPending) return <p>{texts.common.loading}</p>

  return (
    <main>
      <h1>{appConfig.appName}</h1>
      <Messages error={urlError} />
      {session ? (
        <>
          <p>
            {texts.home.loggedInAs} <b>{session.user.email}</b>
          </p>
          <p>
            <Link to="/auth/account">{texts.home.yourAccount}</Link>
          </p>
          <p>
            <button type="button" onClick={() => signOut()}>
              {texts.common.signOut}
            </button>
          </p>
        </>
      ) : (
        <p>
          <button type="button" onClick={() => navigate('/auth/sign-in')}>
            {texts.common.signIn}
          </button>
        </p>
      )}
    </main>
  )
}
