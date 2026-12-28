import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Card from './ui/Card'
import Button from './ui/buttons/Button'
import ButtonLink from './ui/buttons/ButtonLink'
import { errorPageContent } from '../lib/error-page'
import { safeNext } from '../lib/next'
import { texts } from '../lib/texts'
import WrongPath from './WrongPath'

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
  // Map's: a whole page that doesn't exist is the old map with its wrong path
  if (content === errorPageContent(404) && !inline && !title && !message && !children) return <WrongPath />
  const Heading = inline ? 'h2' : 'h1'
  const body = (
    <>
      <Heading className={inline ? 'text-heading font-semibold' : 'text-3xl font-semibold tracking-tight'}>{title ?? content.title}</Heading>
      <p className="text-body text-fg-muted">{message ?? content.message}</p>
      {status > 0 && (
        <p aria-hidden="true" className="text-small text-fg-subtle">
          {texts.common.errorCode(status)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        {content.signIn && <ButtonLink to={`/auth/sign-in?next=${encodeURIComponent(here)}`}>{texts.common.signIn}</ButtonLink>}
        {content.retry && <Button onClick={() => window.location.reload()}>{texts.common.tryAgain}</Button>}
        {window.history.length > 1 && (
          <Button variant="underline" onClick={() => navigate(-1)}>
            {texts.common.goBack}
          </Button>
        )}
        <ButtonLink variant="underline" to="/">
          {texts.common.home}
        </ButtonLink>
      </div>
      {children}
    </>
  )
  // Map's look (docs/plans/53): a card, centred on a whole page; inside another page, the card alone
  return inline ? (
    <section role="alert">
      <Card variant="white" className="flex flex-col gap-2 p-6">
        {body}
      </Card>
    </section>
  ) : (
    <main className="mx-auto flex w-full max-w-[28rem] flex-col px-4 py-16">
      <Card variant="white" className="flex flex-col gap-2 p-6">
        {body}
      </Card>
    </main>
  )
}
