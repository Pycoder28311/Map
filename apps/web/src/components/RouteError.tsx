import { isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { isApiError } from '../lib/crud/request'
import { ErrorPage } from './ErrorPage'

/**
 * The router's error screen (errorElement in main.tsx): a page that crashed while rendering, or a
 * thrown response / API error. Details go to the console only, never on the screen.
 */
export function RouteError() {
  const error = useRouteError()
  if (isRouteErrorResponse(error)) return <ErrorPage status={error.status} />
  if (isApiError(error)) return <ErrorPage status={error.status} />
  console.error(error)
  return <ErrorPage status={500} />
}
