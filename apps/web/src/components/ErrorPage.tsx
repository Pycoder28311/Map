import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { errorPageContent } from '../lib/error-page'
import { safeNext } from '../lib/next'
import { texts } from '../lib/texts'

type Props = {
  /** HTTP status the page is about: 404 not found, 403 no access, 401 sign in, 0 offline, 500… */
  status?: number
  /** Replace the standard title / message for this status */
  title?: string
  message?: ReactNode
  /** Extra buttons or links */
  children?: ReactNode
  /** Inside another page (a <section> with an h2) instead of a whole page (<main> with an h1) */
  inline?: boolean
}

/**
 * THE error page of the site, for every status (texts in lib/error-page.ts). Shows only fixed,
 * safe texts: never a server message or error details. Display only: the server checks every request.
 */
export function ErrorPage({ status = 500, title, message, children, inline = false }: Props) {
  const content = errorPageContent(status)
  const navigate = useNavigate()
  const location = useLocation()
  const here = safeNext(location.pathname + location.search + location.hash, '/')
  const Heading = inline ? 'h2' : 'h1'
  const body = (
    <>
      <Heading>{title ?? content.title}</Heading>
      <p>{message ?? content.message}</p>
      {status > 0 && <p aria-hidden="true">{texts.common.errorCode(status)}</p>}
      <p>
        {content.signIn && (
          <>
            <Link to={`/auth/sign-in?next=${encodeURIComponent(here)}`}>{texts.common.signIn}</Link>{' '}
          </>
        )}
        {content.retry && (
          <>
            <button type="button" onClick={() => window.location.reload()}>
              {texts.common.tryAgain}
            </button>{' '}
          </>
        )}
        {window.history.length > 1 && (
          <>
            <button type="button" onClick={() => navigate(-1)}>
              {texts.common.goBack}
            </button>{' '}
          </>
        )}
        <Link to="/">{texts.common.home}</Link>
      </p>
      {children}
    </>
  )
  return inline ? <section role="alert">{body}</section> : <main>{body}</main>
}
