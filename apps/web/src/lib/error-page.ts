// The generic error page, by HTTP status. One table for every error the site shows
// as a whole page: an address that doesn't exist, no permission, a failed load, a crash.
// (Map's API errors: lib/api/client.ts, docs/plans/51)
import { ApiError } from './api/client'
import { texts } from './texts'

export type ErrorPageContent = {
  title: string
  message: string
  /** Show "Sign in" (401) */
  signIn?: boolean
  /** Show "Try again" (reload): temporary problems */
  retry?: boolean
}

/** The texts are in lib/texts.ts (errorPages); here only which buttons each page offers */
const page = (status: number, extra: Partial<ErrorPageContent> = {}): ErrorPageContent => ({ ...texts.errorPages[status]!, ...extra })
const PAGES: Record<number, ErrorPageContent> = {
  0: page(0, { retry: true }),
  400: page(400),
  401: page(401, { signIn: true }),
  403: page(403),
  404: page(404),
  429: page(429, { retry: true }),
  500: page(500, { retry: true }),
}

/** The content for a status; anything unknown counts as a server error (500) */
export function errorPageContent(status: number): ErrorPageContent {
  if (PAGES[status]) return PAGES[status]
  if (status === 405 || status === 410) return PAGES[404]!
  if (status >= 400 && status < 500) return PAGES[400]!
  return PAGES[500]!
}

/** The status to show for any error (an API error's own status, else 500) */
export const statusOf = (error: unknown): number => (error instanceof ApiError ? error.status : 500)
