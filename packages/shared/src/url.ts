// THE rule for web addresses people type in (a note's link, a profile website…), used by the API
// (refuses anything else when saving) and the forms (error under the field). Pages check again
// when showing one (apps/web/src/lib/safe-url.ts → <SafeLink>).
import { z } from 'zod'
import { messages } from './messages'

export const URL_MAX = 2000

// The standard URL parser of browsers and Workers (this package has no DOM / Worker types of its own)
type ParsedUrl = { protocol: string; hostname: string; username: string; password: string }
const UrlParser = (globalThis as unknown as { URL: new (url: string) => ParsedUrl }).URL

/**
 * Only https:// and http:// with a real host, no user name or password inside. Refuses
 * javascript:, data:, vbscript:, file:, "//host" (no scheme), and anything that isn't an address.
 */
export function isSafeUrl(raw: string): boolean {
  if (raw.length > URL_MAX) return false
  let u: ParsedUrl
  try {
    u = new UrlParser(raw) // absolute addresses only: no base
  } catch {
    return false
  }
  return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname !== '' && u.username === '' && u.password === ''
}

export const safeUrlSchema = z
  .string()
  .trim()
  .max(URL_MAX, messages.maxChars(URL_MAX))
  .refine(isSafeUrl, messages.enterWebAddress)
