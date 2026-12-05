# Backend setup (Map's own parts)

The backend is BackendFormat's (Hono + Drizzle + Better Auth on Cloudflare Workers, D1 and R2). Its setup, development, deploy,
backups and checks are in the [README](../README.md) ("First-time setup" … "Checks"), every variable and secret in
[`apps/api/README.md`](../apps/api/README.md#variables-and-secrets-cloudflare--worker--settings--variables-and-secrets), and the
everyday commands in [`COMMANDS.md`](../COMMANDS.md). This page keeps only what is Map's: its Cloudflare resources, its settings,
the desktop app, the outside services, and moving to another account.

## What runs where

One Worker (`map`) serves the website and the API on one domain:

```
request ─┬─ /api/*          → apps/api/src/index.ts (env check → CORS → CSRF → rate limit → route)
         ├─ /assets/*, files of apps/web/public → served directly (the Worker doesn't run)
         └─ everything else → the website (apps/web/dist), with the public config written into the page
```

The desktop app (Tauri) calls the same API from `tauri://localhost` (Linux/macOS) or `http://tauri.localhost` (Windows), signs in
with a bearer token (`BEARER_TOKENS: true`), and reads the public config from `GET /api/public-config` (it has no page for the Worker
to write it into).

## Cloudflare resources

| Resource | Name / id | Binding | Notes |
|---|---|---|---|
| D1 | `map-db-v2` | `DB` | migrations: `apps/api/drizzle-v2` (`npm run db:migrate:local`; the deploy applies them remotely). The old `map-db` (integer ids) is kept for 30 days after the switch-over (docs/plans/54) |
| R2, uploads | `map-files` | `FILES` | pictures of notes, articles, maps, profiles (`/api/files`); public through the Worker, or `FILES_PUBLIC_URL` |
| R2, map boards | `map-boards` | `BOARDS` | **private**, never a custom domain or `r2.dev`; one file per map, only through `GET`/`PUT /api/maps/:id/file` |
| Rate limits | `3001`–`3007` | `AUTH_STRICT`, `AUTH_EMAIL`, `API_GENERAL`, `ADMIN`, `USER_LOOKUP`, `COMMENTS`, `SOCIAL_WRITES` | ids are account-wide: GrowMe uses `1001`/`1002`, the BackendFormat template `2001`–`2004`; never reuse another Worker's |

Create them once (in `apps/api`): `npx wrangler d1 create map-db-v2` (its id into `wrangler.jsonc`),
`npx wrangler r2 bucket create map-files`, `npx wrangler r2 bucket create map-boards`.

## Map's settings

Besides BackendFormat's variables (`apps/api/README.md`), Map sets in `wrangler.jsonc` `vars`:

| Name | Value | Why |
|---|---|---|
| `APP_NAME` | `Map` | emails, the public config |
| `EMAIL_VERIFICATION` | `true` | Map always confirms the email first |
| `EMAIL_CODES` | `true` | sign-in with a 6-digit code by email |
| `BEARER_TOKENS` | `true` | the desktop app |
| `SECURITY_LOG` | `true` | sign-ins and password/passkey changes, 90 days, on the account page |
| `WEB_ORIGINS` | the site, `localhost:5173`, `127.0.0.1:5173`, `tauri://localhost`, `http://tauri.localhost` | the local website (with `API_PROXY=live`) and the desktop app |
| `APP_SCHEME` | empty | set when the desktop app gets deep links (Google sign-in there) |
| `MAINTENANCE` | **dashboard only**, empty | `read-only` makes every change under `/api` answer 503 (docs/plans/54); a value in `wrangler.jsonc` would come back with every deploy |

Email is required in Map (`RESEND_API_KEY` + `EMAIL_FROM`): sign-up confirmation, password reset and sign-in codes are always on.

## Outside services

- **Email (Resend):** `onboarding@resend.dev` (Resend's test sender) delivers only to the Resend account's own address. For real
  users, verify Map's domain in Resend and change only `EMAIL_FROM`.
- **Google sign-in:** a Web application OAuth client "Map", redirect URIs `https://map.kopotitore.workers.dev/api/auth/callback/google`
  and `http://localhost:8787/api/auth/callback/google`. Off on the desktop app (no deep links yet).
- **Turnstile:** `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (docs/plans/46); the sign-in pages send its token once both are set.

## First admin

Every new user is a `user`. Map has no admin pages yet (BackendFormat's `/api/admin` isn't mounted); when it has, an admin is set in
the database and needs a passkey sign-in to use them:
`npx wrangler d1 execute DB --remote --command "UPDATE user SET role='admin' WHERE email='<your email>'"` (in `apps/api`).

## Moving to another Cloudflare account

| Item | Action | Changes in |
|---|---|---|
| Login | `npx wrangler logout`, `npx wrangler login` with the new account | — |
| D1 | old: `npx wrangler d1 export DB --remote --output map.sql`; new: `d1 create map-db-v2`, `d1 execute map-db-v2 --remote --file map.sql` | `wrangler.jsonc` `database_id` |
| R2 | copy `map-files` and `map-boards` **with the same keys** (rclone or Cloudflare's R2 data migration) | `wrangler.jsonc` `bucket_name` if renamed |
| Rate limits | ids are per account: `3001`–`3007` can stay | — |
| Secrets | `npm run secrets:production -w apps/api` | — |
| Domains | a new `workers.dev` subdomain or a custom domain | `vars` (`BETTER_AUTH_URL`, `WEB_ORIGINS`), Google redirect URIs, `SITE_URL` in `apps/web/src/config.ts` (the desktop app) |
| Builds | connect the repo in the new account (README "Deploying") | Cloudflare dashboard |

When `BETTER_AUTH_URL`'s domain changes, everyone signs in once more (cookies belong to the old domain).
