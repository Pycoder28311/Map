import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { setUnauthorizedHandler } from '../../lib/api/client'
import { signOut } from '../../lib/auth-client'

/**
 * Map's: the API answered 401 (the session ended on the server), so it signs out here too, then to the sign-in page. Several calls
 * can fail together: only the first one acts. (BackendFormat's RequireAuth only guards the page; this was in Map's own one)
 */
export default function SignOutOnUnauthorized() {
  const navigate = useNavigate()
  useEffect(() => {
    let signingOut = false
    setUnauthorizedHandler(() => {
      if (signingOut) return
      signingOut = true
      void signOut().finally(() => navigate('/auth/sign-in', { replace: true }))
    })
    return () => setUnauthorizedHandler(undefined)
  }, [navigate])
  return null
}
