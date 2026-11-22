import { statusOf } from '../lib/error-page'
import { ErrorPage } from './ErrorPage'

/**
 * The error page for a failed API request (e.g. useItem's `error`): 404 → "Page not found",
 * 403 → "No access", 401 → "Please sign in", network → "Can't reach the server", else "Something went wrong".
 */
export function ApiErrorPage({ error, inline = true }: { error: unknown; inline?: boolean }) {
  return <ErrorPage status={statusOf(error)} inline={inline} />
}
