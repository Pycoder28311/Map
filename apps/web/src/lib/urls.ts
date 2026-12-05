import { safeHref } from './safe-url'
import { SITE_URL } from '../config'
import { isDesktop } from './platform'

/**
 * Absolute URL of a page of the website, for links that come back from emails or Google.
 * Website: this page's own origin. Desktop: the live website, because email links open in the
 * system browser, which can't open tauri://localhost.
 */
export const appUrl = (path: string) => `${isDesktop ? SITE_URL : window.location.origin}${path}`

/** "https://" in front of an address typed without a scheme */
export const withScheme = (url: string) => (/^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`)

/**
 * Opens an address a person wrote (a link in an article, a profile's links) in a new tab, which cannot reach back to this page. Only
 * what SafeLink would make a link (BackendFormat's safeHref, docs/plans/53): http(s) and this site's paths; `javascript:`, `data:`
 * and the like open nothing. Answers whether it opened
 */
export function openInNewTab(url: string): boolean {
  const target = safeHref(url)
  if (!target) return false
  window.open(target.kind === 'external' ? target.href : target.path, '_blank', 'noopener,noreferrer')
  return true
}
