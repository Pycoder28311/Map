# Backend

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
npm install                                     # at the repo root
npm run dev --workspace backend                 # http://localhost:8787
npm run typecheck --workspace backend
npm run deploy --workspace backend              # build the app first: npm run build --workspace app
npm run cf-typegen --workspace backend          # after changing wrangler.jsonc or .dev.vars
npm run secrets:production --workspace backend  # upload .secrets.production.json
```

- Setup, configuration (every domain and secret), moving accounts: [`instructions/backend-setup.md`](../../instructions/backend-setup.md)
- Adding a table and its API: [`instructions/adding-a-resource.md`](../../instructions/adding-a-resource.md)
- Request/response contracts and `APP_NAME`, shared with the app: [`packages/map-shared`](../../packages/map-shared/src)
