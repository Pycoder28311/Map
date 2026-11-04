/**
 * Only allows a path on this site as "next" (where to go after sign-in), so a link can't send users
 * to another website. Refuses "//x", "/\x" (browsers read a backslash as a slash), "javascript:",
 * control characters, and anything that resolves to another origin.
 */
export function safeNext(next: string | null, fallback = '/auth/account') {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback
  // a backslash (browsers read it as "/") or any control character (newlines, tabs…)
  if ([...next].some((ch) => ch === '\\' || ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) return fallback
  try {
    const url = new URL(next, window.location.origin)
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : fallback
  } catch {
    return fallback
  }
}
