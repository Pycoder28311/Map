// Is this value safe to show as a link? Checked again when SHOWING, even though the API checked it
// when saving: old rows, other writers or a changed rule must never become a dangerous link.
import { isSafeUrl, URL_MAX } from '@backendformat/shared'
import { safeNext } from './next'

export type SafeHref = { kind: 'internal'; path: string } | { kind: 'external'; href: string } | null

/**
 * - a path on this site ("/demo/notes") or a full address of this site → internal (router link)
 * - another site over https/http → external (opens in a new tab, without access to this page)
 * - anything else (javascript:, data:, "//host", not a string…) → null: show it as text only
 */
export function safeHref(value: unknown): SafeHref {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (!v || v.length > URL_MAX) return null
  if (v.startsWith('/')) {
    const path = safeNext(v, '') // refuses "//host", "/\host", control characters
    return path ? { kind: 'internal', path } : null
  }
  if (!isSafeUrl(v)) return null
  const u = new URL(v)
  if (u.origin === window.location.origin) return { kind: 'internal', path: u.pathname + u.search + u.hash }
  return { kind: 'external', href: u.href }
}
