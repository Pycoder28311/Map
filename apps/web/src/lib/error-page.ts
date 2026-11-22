// The texts of the generic error page, by HTTP status. One table for every error the site shows
// as a whole page: an address that doesn't exist, no permission, a failed load, a crash.
import { isApiError } from './crud/request'

export type ErrorPageContent = {
  title: string
  message: string
  /** Show "Sign in" (401) */
  signIn?: boolean
  /** Show "Try again" (reload): temporary problems */
  retry?: boolean
}

const PAGES: Record<number, ErrorPageContent> = {
  0: { title: "Can't reach the server", message: 'Check your connection and try again.', retry: true },
  400: { title: 'Something is wrong with this address', message: 'Check the link and try again.' },
  401: { title: 'Please sign in', message: 'You need to be signed in to see this page.', signIn: true },
  403: { title: 'No access', message: "You don't have permission to see this page." },
  // the same page for "doesn't exist" and "not yours": the API answers 404 for both on purpose
  404: { title: 'Page not found', message: "This page doesn't exist, or it was moved or deleted." },
  429: { title: 'Too many requests', message: 'Please wait a moment and try again.', retry: true },
  500: { title: 'Something went wrong', message: 'Please try again in a moment.', retry: true },
}

/** The content for a status; anything unknown counts as a server error (500) */
export function errorPageContent(status: number): ErrorPageContent {
  if (PAGES[status]) return PAGES[status]
  if (status === 405 || status === 410) return PAGES[404]!
  if (status >= 400 && status < 500) return PAGES[400]!
  return PAGES[500]!
}

/** The status to show for any error (an API error's own status, else 500) */
export const statusOf = (error: unknown): number => (isApiError(error) ? error.status : 500)
