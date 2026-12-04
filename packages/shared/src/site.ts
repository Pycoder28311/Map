// THE settings file of a site: every choice that changes from one site to another and isn't a
// secret, in one place. Used by both the API and the website. Change the values freely.
//
// Not here (they live where Cloudflare reads them):
//  - names, database, rate limits (how many requests a minute): apps/api/wrangler.jsonc
//  - switches set per deploy (security log, email verification) and keys: apps/api/wrangler.jsonc
//    "vars" and the Worker's Variables and Secrets (apps/api/README.md)
//  - texts shown to people: apps/web/src/lib/texts.ts (website), apps/api/src/emails.ts (emails)

export const site = {
  session: {
    /** A sign-in lasts this long without use */
    days: 7,
    /** Extended at most once per this many hours (fewer writes) */
    refreshHours: 24,
    /**
     * How long a signed copy of the session in the cookie is trusted without reading D1. Higher =
     * fewer reads; but a sign-out elsewhere, a ban or a role change can take this long to apply.
     * Cost: at most 1 session read (2 rows) per active user per this many seconds.
     */
    cookieCacheSeconds: 30,
    /** Sensitive actions (passkeys, deleting the account) need a sign-in from the last N minutes */
    freshMinutes: 10,
  },
  admin: {
    /** Admin power lasts this long after a passkey sign-in; then the admin signs in again */
    passkeySessionHours: 12,
  },
  account: {
    // Map: 8, as its sign-up, reset and password forms have always asked (docs/plans/46)
    passwordMin: 8,
    passwordMax: 128,
    // Map: 80, the profile's name field (features/profile/NameForm.tsx)
    nameMax: 80,
    /** The password-reset link works for this long */
    resetLinkMinutes: 60,
    /** The email-verification link works for this long (EMAIL_VERIFICATION on) */
    verifyLinkHours: 24,
    /** Accounts never verified are deleted after this many days (EMAIL_VERIFICATION on; 0 = never) */
    deleteUnverifiedAfterDays: 7,
  },
  securityLog: {
    /** Security-log rows are deleted after this many days (SECURITY_LOG on) */
    keepDays: 90,
  },
  crud: {
    /** Rows per list page when the request doesn't say */
    pageSize: 20,
    /** The most rows a list request may ask for */
    maxPageSize: 100,
  },
  /**
   * Caching: where each kind of data is kept so fewer requests reach the server (docs/caching.md).
   *  - sign-in data and private data: only the website's memory (React cache)
   *  - public data that changes rarely: also Cloudflare's cache ('edge' in ./caching.ts, per table)
   *  - static files and uploads: Cloudflare's CDN and the browser
   */
  cache: {
    /**
     * React cache: data counts as fresh this long; inside it, pages show it with no request. Your own
     * changes show at once anyway; this only limits how soon changes made ELSEWHERE (other users,
     * your other devices) appear without a reload.
     */
    staleSeconds: 5 * 60,
    /** Cloudflare's cache for public tables with `cache: true`: a change purges it at once (docs/caching.md) */
    edgeSeconds: 60 * 60,
    /** Uploaded files, in the browser and Cloudflare's CDN (they never change: a new upload gets a new address) */
    filesSeconds: 365 * 24 * 60 * 60,
  },
  uploads: {
    /** Largest image, in bytes (0 = no images) */
    // Map (docs/plans/50): the old images route's limit
    imageMaxBytes: 10 * 1024 * 1024,
    /** Largest document (PDF), in bytes (0 = no documents: only images are accepted) */
    // Map: images only, as before
    documentMaxBytes: 0,
    /** Most files one user may have stored (0 = no limit) */
    // Map: no limit, as before (every image of every note, article and map is a file)
    maxFilesPerUser: 0,
  },
} as const
