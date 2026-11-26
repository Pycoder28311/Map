// The attack trail: one line in Cloudflare's Workers Logs for every refused request that may be an
// attack (rate limits, requests from other websites, admin probes, failed sign-ins, Turnstile).
// No D1 reads or writes. Search them in Cloudflare → Workers → your Worker → Logs:
// filter `event = "refused"`, then group by `kind`, `ip` or `path`.
//
// Never logs emails, passwords, tokens, cookies or request bodies: only the kind, the method, the
// path (with secret parts cut out), the status, the client address and its country.

export type RefusalKind =
  | 'rate_limited' // a limit of middleware/rate-limit.ts or the per-email limit
  | 'forbidden_origin' // a change sent from another website (middleware/csrf.ts)
  | 'admin_denied' // /api/admin/* by someone who isn't an admin (they get 404)
  | 'admin_reauth' // an admin without a recent passkey sign-in (403)
  | 'auth_refused' // Better Auth refused: wrong password, failed Turnstile, failed passkey…
  | 'upload_refused' // a file of the wrong type or size, or over the user's limit

/** Path segments that carry secrets: the reset-password token */
const SECRET_PATHS: [RegExp, string][] = [[/\/reset-password\/[^/]+/, '/reset-password/:token']]

export function safePath(pathname: string) {
  return SECRET_PATHS.reduce((p, [re, to]) => p.replace(re, to), pathname)
}

export function logRefusal(request: Request, kind: RefusalKind, status: number, detail?: Record<string, string | number>) {
  const url = new URL(request.url)
  const cf = (request as Request & { cf?: { country?: string } }).cf
  console.warn(
    JSON.stringify({
      event: 'refused',
      kind,
      status,
      method: request.method,
      path: safePath(url.pathname), // never the query: it can carry codes and tokens
      ip: request.headers.get('cf-connecting-ip') ?? 'unknown',
      country: cf?.country ?? null,
      ...detail,
    }),
  )
}
