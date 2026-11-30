# Backend setup (new machine, new project or new Cloudflare account)

How to run Map's backend (Hono + Drizzle + Better Auth on Cloudflare Workers with D1 and R2), set it
up on a new computer, start another project from it, or move it to another Cloudflare account. To add
tables, see `adding-a-resource.md`.

## What runs where

One Worker (`map`) serves both the website and the API on the same domain:

```
request ─┬─ /api/*, /images/* → apps/api/src/index.ts (checkEnv → CORS → CSRF → rate limit → route)
         └─ everything else   → the website, built into apps/web/dist (SPA fallback)
```

The desktop app (Tauri) calls the same API from `tauri://localhost` (Linux/macOS) or
`http://tauri.localhost` (Windows) and signs in with a bearer token (Better Auth `bearer()` plugin;
the token comes in the `set-auth-token` response header).

## Core vs project files

Copy the **core** into a new project; rewrite the **project** files.

| Core (the same everywhere) | Project (per app) |
|---|---|
| `apps/api/src/lib/*` | `packages/map-shared/src/app.ts` (`APP_NAME`) |
| `apps/api/src/middleware/*` | `apps/api/src/db/schema.ts`, `db/auth-schema.ts` (generated) |
| `apps/api/better-auth.config.ts` (keep in sync with `auth.ts`) | `apps/api/src/resources/*` |
| `packages/map-shared/src/errors.ts`, `pagination.ts`, `common.ts` | `apps/api/src/auth.ts` (sign-in methods), `emails.ts` (texts) |
| root `package.json` (workspaces) | `apps/api/src/index.ts` (mounted resources) |
| | `apps/api/wrangler.jsonc`, `.dev.vars.example` (names, IDs, domains) |

Starting a new project: rename `@map/shared` (in `packages/map-shared/package.json`, the backend
dependency and all imports) and set `APP_NAME`.

## 1. Install

```
npm install            # at the repo root: installs app + backend + packages/shared together
```

One lockfile and one `node_modules` at the root. A workspace only gets its own `node_modules` for
packages whose version differs (the backend's TypeScript 5.9 vs the app's 6.0). Add packages with
`npm install <pkg> --workspace backend` (or `--workspace app`).

## 2. Configuration: one place per environment

The app name is not configuration: it is `APP_NAME` in `packages/map-shared/src/app.ts`. Everything that
changes per environment is listed here; the code contains no domains.

| Name | Kind | Production (`wrangler.jsonc` / secret) | Local (`.dev.vars`) |
|---|---|---|---|
| `BETTER_AUTH_URL` | var | `https://map.kopotitore.workers.dev` | `http://localhost:8787` |
| `WEB_ORIGINS` | var | `https://map.kopotitore.workers.dev,http://localhost:5173,http://127.0.0.1:5173,tauri://localhost,http://tauri.localhost` (the two local ones: the local website uses the live API) | `http://localhost:5173,http://127.0.0.1:5173` |
| `IMAGES_URL` | var | `https://images.testingggg.lol` | `http://localhost:8787/images` |
| `IMAGES_FOLDER` | var | `map` | `map` |
| `EMAIL_FROM` | var | `onboarding@resend.dev` (address only; the name is `APP_NAME`; see §5) | same |
| `APP_SCHEME` | var | empty (set when desktop deep links exist) | empty |
| `APP_NAME` | var | `Map` (emails, the public config; docs/plans/45) | from `wrangler.jsonc` |
| `EMAIL_VERIFICATION` | var | `true` (Map always confirms the email first) | from `wrangler.jsonc` |
| `SECURITY_LOG` | var | `true`: sign-ins, password and passkey changes kept 90 days, `GET /api/me/events` (docs/plans/46) | from `wrangler.jsonc` |
| `PASSWORD_BREACH_CHECK` | var, optional | on (unset): new passwords found in known leaks are refused (Have I Been Pwned; only 5 characters of a hash leave the Worker) | `off` only when your machine can't reach `api.pwnedpasswords.com` |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | var + secret | **not yet**: set them only with docs/plans/52 (the pages must send the Turnstile token first, or sign-in stops) | unset |
| `MAINTENANCE` | var, **dashboard only** | empty; `read-only` makes every change under `/api` answer 503 (docs/plans/54). Never put it in `wrangler.jsonc`: deploys would write it back | empty |
| `BETTER_AUTH_SECRET` | secret | `.secrets.production.json` | its own value (`openssl rand -base64 32`) |
| `RESEND_API_KEY` | secret | `.secrets.production.json` | a Resend key |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secrets, optional | `.secrets.production.json` | optional; Google is off without both |

| File | In git | Holds |
|---|---|---|
| `apps/api/wrangler.jsonc` | yes | production domains (`vars`), bindings, IDs |
| `apps/api/.dev.vars.example` | yes | every name, placeholders only: the template |
| `apps/api/.dev.vars` | **no** | all local values, domains and secrets together |
| `apps/api/.secrets.production.json` | **no** | production secrets: `{ "BETTER_AUTH_SECRET": "…", … }` |

- **Local:** `cp apps/api/.dev.vars.example apps/api/.dev.vars`, fill it in. Values there override
  `vars`.
- **Production secrets:** fill `apps/api/.secrets.production.json`, then
  `npm run secrets:production --workspace backend` (uploads all of them in one request). Keep a copy
  in a password manager; the file can be deleted afterwards.
- Every variable is checked by `apps/api/src/lib/env.ts` on the first request. A missing one answers
  `500 SERVER_MISCONFIGURED` and logs the variable's **name** (never its value).
- After changing `wrangler.jsonc` or `.dev.vars`: `npm run cf-typegen --workspace backend`.
- With `BETTER_AUTH_URL` on localhost the backend treats itself as **development** (`isDev`): the
  local `/images/*` route works only then, and only for keys inside `IMAGES_FOLDER`.

Values that live outside these files: Google OAuth redirect URIs (Google Cloud Console),
`apps/web/src-tauri/tauri.conf.json` (`devUrl`, `productName`, `identifier`), the Vite and Wrangler default
ports (5173, 8787).

## 3. Cloudflare resources

```
npx wrangler login
npx wrangler d1 create map-db               # copy the database_id into wrangler.jsonc
```

- **Images:** the R2 bucket `growme-images` (custom domain `images.testingggg.lol`) is shared with
  GrowMe. Map writes only under `IMAGES_FOLDER` (`map/img/<uuid>.<ext>`); keys are stored in full in
  the database. Bucket-wide settings (lifecycle rules, CORS, the domain) affect both apps.
- **Map files (docs/plans/38):** the R2 bucket `map-boards` (binding `BOARDS`), **private**: no custom domain and no `r2.dev`
  access, ever. Create it once with `npx wrangler r2 bucket create map-boards`. One file per map (`boards/<uuid>.bin`, the board
  codec's bytes after brotli), read and written only by `GET` / `PUT /api/maps/:id/file`; every save writes a new key and deletes
  the old one, so no lifecycle rule is needed.
- **Rate limits:** `namespace_id`s are account-wide. Map uses `3001`–`3007` (docs/plans/44; `3002` and `3004` kept
  for plans 45–46); GrowMe uses `1001`/`1002`, the BackendFormat template `2001`–`2004`. Never reuse another Worker's id.
- **Logs:** `observability` is on: Workers Logs show `cpuTimeMs` per request.
- **compatibility_date** must not be newer than the installed `workerd` supports (`wrangler dev`
  refuses "future" dates).

## 4. Database

```
cd backend
npx @better-auth/cli generate --config better-auth.config.ts --output src/db/auth-schema.ts --yes
npx drizzle-kit generate
npx wrangler d1 migrations apply map-db --local
npx wrangler d1 migrations apply map-db --remote
```

`better-auth.config.ts` must list the same plugins as `src/auth.ts` (they decide the auth tables).
`bearer()` adds no tables.

**First admin** (every new user gets the role `user`):

```
npx wrangler d1 execute map-db --remote --command "UPDATE user SET role='admin' WHERE email='<your email>'"
```

Roles reach existing sessions within 5 minutes (session cookie cache), or immediately after signing in
again.

## 5. External services

- **Email (Resend):** Map sends from `onboarding@resend.dev`, Resend's test sender. It delivers
  **only to the email of the Resend account**, so test sign-ups must use that address. The API key must
  be allowed to send from that domain (a key restricted to another domain is refused with `403`). For a
  launch, verify Map's own sending domain in Resend and change only `EMAIL_FROM`.
- **Google sign-in:** a **Web application** OAuth client named "Map", redirect URIs
  `https://map.kopotitore.workers.dev/api/auth/callback/google` and
  `http://localhost:8787/api/auth/callback/google`.

## 6. Run and deploy

```
npm run dev --workspace app              # website, http://localhost:5173, /api proxied to the LIVE Worker
npm run dev --workspace backend          # optional local API (and apps/web/dist), http://localhost:8787
npm run typecheck --workspace backend
npm run build --workspace app            # the Worker serves apps/web/dist: build before deploying
npm run deploy --workspace backend       # manual deploy
```

**Automatic deploys (Cloudflare Workers Builds):** the build must run from the repo root (workspaces).
In the Worker → Settings → Build: **root directory** `/`, **build command**
`npm run build --workspace app`, **deploy command** `npm run deploy --workspace backend`.
Apply new migrations with `--remote` **before** pushing code that uses them.

## 7. Moving to another Cloudflare account

| Item | Action | Changes in |
|---|---|---|
| Login | `npx wrangler logout`, `npx wrangler login` with the new account | — |
| D1 | old account: `npx wrangler d1 export map-db --remote --output map.sql`; new: `d1 create map-db`, `d1 execute map-db --remote --file map.sql` | `wrangler.jsonc` `database_id` |
| R2 images | copy every object under `map/` to the new bucket **with the same keys** (rclone or Cloudflare's R2 data migration), connect the new image domain | `wrangler.jsonc` `bucket_name`, `IMAGES_URL` |
| Rate limits | ids are per account: `3001`–`3007` can stay | — |
| Secrets | `npm run secrets:production --workspace backend` | — |
| Domains | new `workers.dev` subdomain or a custom domain | `wrangler.jsonc` `vars` (`BETTER_AUTH_URL`, `WEB_ORIGINS`), Google redirect URIs |
| Builds | connect the repo in the new account (settings in §6) | Cloudflare dashboard |

When `BETTER_AUTH_URL`'s domain changes, sessions end once (cookies belong to the old domain). Image
keys and database rows don't change.

## 8. Security defaults included

CSRF protection (untrusted website origins are rejected; the production origin must be in
`WEB_ORIGINS` because browsers send `Origin` on same-site POSTs too), rate limits (strict on sign-in and
email actions), env validation, owner filtering in every repo, image signature checks, one error
format, cookies `SameSite=Lax` (website and API share a site), bearer tokens for the desktop app, and
the local image route limited to development and to this app's folder.
