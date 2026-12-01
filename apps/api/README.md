# @backendformat/api

Cloudflare Worker: Hono + Better Auth + Drizzle on D1. Serves `/api/*`, and the pages of the React
build from `apps/web` with the public config written into them (`src/lib/serve-page.ts`). The
built JS / CSS / images are served directly, without running the Worker. See the root README for
development and deploy commands.

## Auth at a glance

| Feature | On when |
|---|---|
| Email + password (10–128 chars, leaked passwords rejected). Sign-up signs in right away | always |
| Email confirmation: sign-up emails a link, the account signs in only after opening it | `EMAIL_VERIFICATION: true` (needs email) |
| Password reset by email | `RESEND_API_KEY` + `EMAIL_FROM` are set |
| Google sign-in | `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` are set |
| Turnstile bot check (sign-up, every sign-in, reset, "send the link again") | `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` are set (required on a public site) |
| Passkeys (Face ID, fingerprint, device PIN, security keys) | always (bound to the domain of `BETTER_AUTH_URL`) |
| Admin role | a user whose email is in `ADMIN_EMAILS` and **proven**: signed in with Google, opened a password-reset link, or (EMAIL_VERIFICATION) the confirmation link |
| Admin **power** (admin pages and API) | the admin signed in **with a passkey** less than 12 hours ago (`packages/shared/src/admin.ts`) |

Sign-in sends email only with `EMAIL_CODES` on (a sign-in code). Sign-up sends one only with `EMAIL_VERIFICATION` on.
Changing the email address is not offered; deleting the account needs the password.
Session lengths, link lifetimes and other limits: `packages/shared/src/site.ts`.

Optional features switch on by setting their values — no code change. Half of a pair is an error
(the API answers "server misconfigured" and logs which name is missing, never its value).

## Variables and secrets (Cloudflare → Worker → Settings → Variables and Secrets)

| Name | Type | Required | Value |
|---|---|---|---|
| `BETTER_AUTH_URL` | Text | yes | The site's address, e.g. `https://backendformat.<you>.workers.dev` (no trailing slash) |
| `BETTER_AUTH_SECRET` | Secret | yes | Random, 32+ characters. Changing it signs everyone out |
| `RESEND_API_KEY` | Secret | for password reset | resend.com → API Keys (your domain verified in Resend) |
| `EMAIL_FROM` | Text | for password reset | e.g. `BackendFormat <no-reply@yourdomain.com>` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Secret | for Google | Google Cloud Console → Credentials → OAuth client (Web). Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google` |
| `TURNSTILE_SITE_KEY` | Text | for Turnstile | Cloudflare → Turnstile → add widget (domain = your site) |
| `TURNSTILE_SECRET_KEY` | Secret | for Turnstile | same widget |
| `ADMIN_EMAILS` | Text | no | Comma-separated emails that become admin once proven (Google, or a reset link) |
| `FILES_PUBLIC_URL` | Text | for uploads by the CDN | The upload bucket's custom domain, e.g. `https://files.example.com` (see Uploads) |
| `CF_ZONE_ID` | Text | for CRUD cache purge | your domain → Overview → Zone ID (only with a custom domain) |
| `CF_PURGE_TOKEN` | Secret | for CRUD cache purge | My Profile → API Tokens → custom token: *Zone → Cache Purge → Purge* |

`APP_NAME` (shown in emails), **`SECURITY_LOG`** and **`EMAIL_VERIFICATION`** live in `wrangler.jsonc`:

| `SECURITY_LOG` | Effect |
|---|---|
| `false` (default) | Nothing is written to or read from the security log; `GET /api/me/events` answers 404; the account page hides "Security activity"; the daily cleanup does nothing |
| `true` | Sign-ups, sign-ins, failed sign-ins, password changes / resets and passkey changes are logged (4 D1 writes each) and shown on the account page; kept 90 days |

| `EMAIL_VERIFICATION` | Effect |
|---|---|
| `false` (default) | Sign-up signs in right away; `send-verification-email` and `verify-email` answer 404 |
| `true` (needs `RESEND_API_KEY` + `EMAIL_FROM`, or the Worker refuses to start) | Sign-up emails a link (6 writes, no session yet); opening it confirms the email and signs in (≈5 writes). Sign-in before that: "confirm your email first", with "send the link again" (Turnstile, 5/min per email). Sign-up answers the same whether the email exists or not. Daily: accounts never confirmed and never used are deleted after 7 days (`site.ts`) |

For a site with a **native app** (desktop, mobile) three more switches, all off by default, also in
`wrangler.jsonc` (`test/switches.test.ts`):

| Switch | Effect when on |
|---|---|
| `WEB_ORIGINS` (e.g. `"tauri://localhost,http://127.0.0.1:5173"`) | These origins may call the API: CORS answers them (and only them), CSRF and Better Auth trust them, even cross-site. Empty (default): only the site itself, no CORS at all. A malformed list stops the Worker (500) instead of trusting the wrong thing |
| `BEARER_TOKENS: true` | A native app keeps its session as a token: sign-in answers carry `set-auth-token` (readable by `WEB_ORIGINS`), and `Authorization: Bearer <token>` is a session. Off: tokens are ignored |
| `EMAIL_CODES: true` (needs `RESEND_API_KEY` + `EMAIL_FROM`) | Sign-in with a 6-digit code by email, for existing accounts only (never a sign-up), valid 10 minutes: `POST /api/auth/email-otp/send-verification-otp` and `/sign-in/email-otp` (AUTH_STRICT per IP, AUTH_EMAIL per email, Turnstile on sending). The plugin's other endpoints answer 404. The public config says `emailCodes: true` |

**Attack trail.** Every refused request that may be an attack (rate limits, changes sent from other
websites, admin probes, wrong passwords, failed Turnstile) writes one JSON line to Workers Logs
(`src/lib/refusals.ts`): no D1, and never emails, passwords, tokens or query strings. Cloudflare →
Workers → your Worker → Logs, filter `event = "refused"`, group by `kind` or `ip`.

 `"keep_vars": true` there keeps the
dashboard values on every deploy; secrets are always kept. Use the **runtime** Variables and Secrets,
not the Build variables.

## Uploads (images and documents)

Off until an R2 bucket is bound as `FILES`: `npm run init-site -- --create-bucket` (makes
`<name>-files` and adds it to `wrangler.jsonc`), or `--bucket <name>` for one you have. Without it,
every `/api/files` path is 404 and the website hides its file pickers.

| Request | Who | D1 | R2 |
|---|---|---|---|
| `POST /api/files` (form field `file`) | signed in | ≤ `maxFilesPerUser` reads (the count), 2 writes | 1 write |
| the file itself (its `url`) | anyone with the address | **0** | with `FILES_PUBLIC_URL`: from the CDN (the first time per data center, 1 read); without: `GET /api/files/:key` through the Worker, 1 read (0 when the Cache API has it) |
| `GET /api/files` | signed in: own files | P + 1 reads | – |
| `DELETE /api/files/:id` | the owner | 3 reads, 1 write | 1 delete |

- **Types** come from the file's first bytes (`packages/shared/src/files.ts`): JPEG, PNG, WebP, GIF
  images and PDF documents. Never SVG or Office files. Names and claimed types are ignored.
- **Limits** in `packages/shared/src/site.ts` → `uploads` (size per kind, files per user) and
  `cache.filesSeconds` (how long the browser and the CDN keep a file: 1 year).
- **Served by the CDN (recommended, needs your own domain on Cloudflare).** Cloudflare → R2 → the
  bucket → Settings → Custom Domains → connect e.g. `files.example.com` (or `npx wrangler r2 bucket
  domain add <bucket> --domain files.example.com --zone-id <zone id>`), then set the variable
  `FILES_PUBLIC_URL=https://files.example.com`. Files are then served straight from R2 by
  Cloudflare's CDN: the Worker never runs, and the browser keeps them a year. Their keys end with
  the type (`.jpg`, `.pdf`…), which Cloudflare's CDN caches by default; the pages' CSP allows that
  domain's images. Optional, in that domain's dashboard: Hotlink Protection (other websites can't
  embed your files) and a Transform Rule adding `X-Content-Type-Options: nosniff`.
- **Without it** (e.g. on `*.workers.dev`): `GET /api/files/:key` through the Worker, with the
  Cache API, `nosniff`, a sandbox CSP and `Cross-Origin-Resource-Policy: same-origin`.
- **Served safely either way**: their own type only (stored with the file), documents as a
  download. Keys are random UUIDs: public to whoever has the link, impossible to guess.
- **Using a file in a table**: the column holds the file's **key** (validate it with
  `fileKeySchema`, shared); the website builds the address with `fileUrl(appConfig.filesUrl, key)`,
  so moving the files to another domain changes no data. In a form: a field with `type: 'file'`
  (docs/crud-frontend.md) or `<FileUpload>`.
- **Deleting**: the owner deletes (bytes, row and this data center's cached copy; every data center's
  with `CF_ZONE_ID`). Deleting the account deletes all its files. A file a table no longer uses
  stays until its owner deletes it.

## Sending emails (any feature)

`src/lib/email.ts`, with the texts in `src/emails.ts`:

```ts
import { emailAdmins, emailUser } from '../lib/email'
import { messageEmail } from '../emails'
import { getConfig } from '../lib/config'

// e.g. in a CRUD hook (ctx has env + waitUntil): runs after the response, failures are only logged
afterCreate: (ctx, row) => {
  const content = messageEmail(getConfig(ctx.env), { subject: 'Order received', lines: [`Order ${row.id} is in.`] })
  emailUser(ctx, row.userId, content) // the user's own address, only once proven (1 D1 read)
  emailAdmins(ctx, content) // every ADMIN_EMAILS address (no read)
}
```

They send nothing without email set up. `emailUser` never mails an unproven address (someone may
have typed a stranger's email at sign-up), and nothing ever mails an address from a request body,
so the site can't be used to send spam. `messageEmail` escapes every value; button links must be
built from `config.baseURL`.

## Files

```
src/
├── index.ts               middleware order, routes, daily cleanup (cron: security log, unconfirmed accounts)
├── bindings.ts            types of every binding / variable / secret
├── auth/
│   ├── options.ts         THE Better Auth configuration (also used by better-auth.config.ts)
│   ├── index.ts           getAuth(env): one Better Auth per Worker instance
│   ├── events.ts          security log writes (only with SECURITY_LOG: true)
├── emails.ts              email texts (HTML + plain text) — edit freely
├── lib/
│   ├── env.ts             validates variables once; reports names, never values
│   ├── config.ts          settings + which optional features are on
│   ├── public-config.ts   publicConfig(): the ONLY settings the pages may know (no secrets)
│   ├── serve-page.ts      the pages: index.html + the config tag (HTMLRewriter)
│   ├── email.ts           sendEmail (Resend over fetch), emailUser, emailAdmins
│   ├── refusals.ts        the attack trail: one log line per refused request (no D1)
│   └── errors.ts          { code, message } errors (same shape as Better Auth)
├── middleware/
│   ├── env.ts             checkEnv: misconfigured deploy → clean 500
│   ├── auth.ts            optionalAuth · requireAuth · requireAdmin
│   ├── csrf.ts            blocks writes from other websites
│   └── rate-limit.ts      per IP, per email, per session, admin, general
├── routes/
│   ├── me.ts              GET /api/me/events (the security log; 404 while it is off)
│   ├── files.ts           /api/files: uploads (R2), off until FILES is bound
│   └── admin.ts           /api/admin/* (requireAdmin once, then the admin tables)
├── lib/crud/              the reusable CRUD system (docs/crud.md)
├── resources/             one defineResource() per table (index.ts lists them); admin.ts = admin tables
└── db/                    Drizzle: auth tables (generated) + auth_event, then your tables
test/                      tests (auth, passkeys, admin, CRUD) in a local Workers runtime (npm test)
```

## Requests

Only what the pages use. Everything else answers the same 404 as an unknown path.

- **Better Auth** (`/api/auth/*`), 23 with email and Google set up (17 always):
  - sign-up / in / out: `sign-up/email`, `sign-in/email`, `sign-out`; with Google `sign-in/social`,
    `callback/google`, `error`
  - passkeys: `passkey/generate-register-options`, `verify-registration`,
    `generate-authenticate-options`, `verify-authentication`, `list-user-passkeys`, `delete-passkey`
  - sessions: `get-session`, `list-sessions`, `revoke-session`, `revoke-other-sessions`
  - account: `update-user`, `change-password`, `delete-user`, `list-accounts`
  - with email: `request-password-reset`, `reset-password`, `reset-password/:token`

  The other 29 are switched off in `src/auth/options.ts` (`NEVER_USED_PATHS`), including every
  endpoint of the admin plugin (all of `/api/auth/admin/*`, also future ones), and Google or email
  routes too while they aren't set up. They answer 404 in `src/index.ts` before Better Auth runs; the
  two with a variable part (`callback/:id`, `reset-password/:token`) can only be blocked there,
  because Better Auth's own `disabledPaths` compares exact paths. **`test/auth-endpoints.test.ts`**
  compares every endpoint Better Auth defines with this list: a Better Auth upgrade that adds one
  fails it until someone allows it or switches it off.
- **Ours**: only with `SECURITY_LOG: true`: `GET /api/me/events?limit=&before=` (security log). The user and session come from
  `get-session` (every page already loads it).
- **CRUD tables**: only the `operations` each one lists (docs/crud.md); admin tables under
  `/api/admin/<table>` (`src/resources/admin.ts`). The template has none yet.

## Admin

**How a request is checked.** Admin-only things live in one place, `/api/admin/*`
(`src/routes/admin.ts`). Every request there, known path or not, goes through `requireAdmin`
(`src/middleware/auth.ts`) before anything else:

1. The session and the user's role are read **fresh from D1**, never from the 30-second cookie copy,
   so a removed role, a ban or a signed-out session stops admin power on the very next request.
2. Not signed in, or the role isn't `admin` → **404**, the same answer as a path that doesn't exist.
   Outsiders can't tell admin routes are there.
3. An admin without admin power right now → **403 `ADMIN_REAUTH_REQUIRED`**, so the page asks for the passkey.
4. Otherwise the route runs. Admin power = `isActiveAdmin` (`packages/shared/src/admin.ts`, the ONE
   rule): role `admin`, not banned, not impersonated, signed in **with a passkey** (user verification)
   less than 12 hours ago.

Plus: the ADMIN rate limit (60/min per session) and `Cache-Control: no-store` on every answer.

**Making something admin-only:**
- a CRUD table → `access: 'admin'` and list it in `src/resources/admin.ts` → served at `/api/admin/<name>`;
- a public table that only admins may change → `access: 'public-read'` (everyone reads; writes need an active admin);
- any other route → add it in `src/routes/admin.ts` (it is behind `requireAdmin` automatically).

**Who is admin:** emails in `ADMIN_EMAILS` once proven (Google sign-in or a reset link), or set
`role = 'admin'` in Cloudflare → D1 → Console. Bans the same way (`banned = 1`). Better Auth's admin
plugin stays only for these fields and to refuse sign-in to banned users; all its endpoints are off.

**Website:** wrap admin pages in `<RequireAdmin>`: signed out → sign-in, not an admin → "Page not
found", an admin without a recent passkey sign-in → asked for the passkey. Display only.

## Security rules (and where they live)

- Cookies `httpOnly`, `secure`, `SameSite=Lax`; trusted origin = `BETTER_AUTH_URL` only (`auth/options.ts`)
- CSRF: Origin / Sec-Fetch-Site check on every write (`middleware/csrf.ts`)
- Rate limits: 5/min per IP and 5/min per email on password, email and credential actions (passkey sign-in and changes too); 60/min per session on admin routes; 120/min per IP otherwise (`middleware/rate-limit.ts`)
- Those sensitive actions accept only JSON bodies up to 10 KB (415 / 413 otherwise), so the per-email limit can always read the email
- Emails sent in the background: same response time whether an account exists or not
- Password reset: 1 hour, single use, signs out every device; same answer for unknown emails
- Sensitive actions need a sign-in from the last 10 minutes
- Opening a reset link marks the email as proven (it reached that inbox)
- Google is the only provider allowed to link to an existing account with the same email
- `role`, `banned`, `emailVerified` can't be set by users; admin only after a proven email
- **Admin power** (`packages/shared/src/admin.ts` → `isActiveAdmin`, used by `/api/admin/*` and CRUD
  admin access; the website shows or hides admin things with the same rule; see "Admin" above):
  role `admin` read fresh from D1 (not the 30 s cookie copy), not
  banned, not impersonated, session created by a **passkey sign-in with user verification**
  (`session.strongAuth`, never settable by a request), less than 12 hours ago. Otherwise an admin is a user
- Passkeys: adding one needs a sign-in from the last 10 minutes and the password (Google-only accounts:
  the recent sign-in). An admin who has a passkey can add or remove passkeys only from a passkey session
- Security log (**off by default**, `SECURITY_LOG`): sign-ups, sign-ins (password, Google, passkey), failed sign-ins, password changes/resets, passkeys added/removed, kept 90 days
- Errors never contain internals; env errors list names only; Resend errors log the status only
- Site pages get CSP, HSTS, frame blocking from `apps/web/public/_headers` (kept when the Worker adds
  the config tag; the page is sent with `no-cache` and no ETag, so a changed setting shows on the next load)

## Changing auth

1. Edit `src/auth/options.ts` (one place for the Worker and the schema generator)
2. If you add a plugin or field: `npm run auth:generate` then `npm run db:generate`
3. `npm test`, then commit — the deploy applies the migration
