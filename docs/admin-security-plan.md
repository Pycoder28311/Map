# Plan: admin-only pages and API (secure admin role + passkey sign-in)

Status: **built** (phases 1–5). Not done here: WAF and Cloudflare Access (§9), and the deploy
steps only the owner can do (§8).

Differences from the original plan, decided while building:
- The audit log page is `GET /api/admin/audit-log` (`/api/admin/<name>` is for admin tables).
- Passkey rules: a **passkey session** may always add/remove passkeys; an **admin who has a passkey**
  may only do it from a passkey session; everyone else confirms with the password (Google-only
  accounts: a sign-in from the last 10 minutes). Renaming a passkey needs only the session.
- `/update-session` and `/admin/set-user-password` are also switched off.
- `/api/me` also returns `passkeySession`. Passkey "options" requests share the 5/min per IP limit.
- Audit rows are written by one middleware on `/api/admin` (every successful write) and by
  `hooks.after` on Better Auth's `/admin/*`, rather than per-resource hooks.
Goal: only real, currently-valid admins who signed in with a **passkey** can open admin pages or use
admin API routes (including CRUD on `access: 'admin'` tables), with no extra steps for normal users
and almost no extra D1 cost.

Out of scope for now: **Cloudflare WAF** and **Cloudflare Access / Zero Trust** (see §9, later).

---

## 0. Ground rules for building it

- **No real database requests.** All work and tests use the local D1 (`wrangler dev`, `--local`,
  the Vitest Workers runtime). Never run `db:migrate:remote` or anything `--remote` while building.
- **The server decides, the frontend only displays.** Every rule is enforced in `apps/api`; the React
  admin gate is convenience, never security.
- **Fail closed.** Any doubt (no session, stale role, banned, impersonated, not passkey, too old) →
  the request is treated as a normal user (403 on admin routes, `NONE` rows in CRUD).
- Every phase ends with `npm run typecheck`, `npm run lint`, `npm run build` and `npm test` passing.
- Work on a feature branch, one commit per phase; merge to `main` only after review.

---

## 1. What "an active admin" means (the single check)

A request is admin **only if all** of these are true, checked on the server on every admin request:

| # | Rule | Why |
|---|---|---|
| 1 | `user.role === 'admin'` read **fresh from D1** (not the 60 s cookie cache) | A demoted admin loses access immediately, not after up to 60 s |
| 2 | Not banned (`banned` false, or `banExpires` in the past) | A banned admin keeps no power |
| 3 | `session.impersonatedBy` is empty | An impersonation session never has admin power (impersonation is also disabled, §5) |
| 4 | `session.strongAuth === true` | The session was created by a **passkey** sign-in (with Face ID / fingerprint / PIN) |
| 5 | Session younger than **12 hours** (`ADMIN_SESSION_MAX_AGE`) | A stolen or forgotten admin session expires soon; normal sessions still last 7 days |

`role === 'admin'` alone (today's `requireRole`) is **not** enough any more.

---

## 2. Phase 1 — the server-side admin check

### 2.1 `apps/api/src/middleware/auth.ts`

- `loadSession(c)`: read the session as today; **if the cached user claims `role === 'admin'`**, read
  it again with `query: { disableCookieCache: true }` (one indexed read). Normal users: no change.
- New `isActiveAdmin(user, session, now = Date.now()): boolean` implementing the 5 rules of §1
  (exported, pure, unit-tested).
- `requireRole('admin')` → rename/replace with `requireAdmin` = `requireAuth` + `isActiveAdmin`,
  else `forbidden()` (403). Keep the old name as an alias only if something uses it.

### 2.2 CRUD (`apps/api/src/lib/crud/routes.ts`)

- In `context(c)`, pass a **mapped** user to `CrudCtx`:
  `user ? { id: user.id, role: isActiveAdmin(user, session) ? 'admin' : 'user' } : null`.
- `access.ts` stays unchanged: `isAdmin` keeps reading `role === 'admin'`, which is now only true for
  an active admin. Admin tables, admin relations and "admins any row" on `public-owner` all follow.
- Cached public list/get (`sessionUnless`) are unaffected (no user, no admin).

### 2.3 `/api/me`

- Add `adminActive: boolean` (the result of `isActiveAdmin`) next to `role`, so the web app can show
  "sign in with a passkey to use admin" instead of a broken admin page.

### 2.4 Config

- `ADMIN_SESSION_MAX_AGE` constant (12 h) in the auth options file, next to the other session constants.

### 2.5 Tests (`apps/api/test/admin.test.ts`)

- Signed out → 401 on an admin route; normal user → 403.
- Admin **without** `strongAuth` (password / Google sign-in) → 403 on admin routes, CRUD admin table
  returns 403/empty exactly like a normal user (no data, no row counts leaked).
- Admin demoted in D1 while the cookie still says admin → 403 on the very next request.
- Banned admin → 403; ban with expired `banExpires` → allowed.
- Session older than 12 h → 403. Impersonation session → 403.
- `isActiveAdmin` unit tests for every rule.

> Until Phase 2 exists, no session can have `strongAuth`, so admin features are **locked for everyone**.
> Merge Phase 1 and Phase 2 together (or accept that gap).

---

## 3. Phase 2 — passkey sign-in (server)

### 3.1 Package

- `npm i -w apps/api @better-auth/passkey@1.7.16` (same version as `better-auth`).
- `npm i -w apps/web @better-auth/passkey@1.7.16` only if the client plugin is not re-exported by
  `better-auth/client/plugins` in this version (check, then pick one).

### 3.2 `apps/api/src/auth/options.ts`

- Add the plugin:
  ```ts
  passkey({
    rpName: config.appName,            // shown by the phone / browser
    // rpID + origin default to BETTER_AUTH_URL: correct on localhost and on the real domain
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  ```
- Session additional field, **not settable by clients**:
  ```ts
  session: { additionalFields: { strongAuth: { type: 'boolean', defaultValue: false, input: false } } }
  ```
- `databaseHooks.session.create.before`: set `strongAuth: true` **only** when
  `ctx.path === '/passkey/verify-authentication'`; every other sign-in (email, Google, reset) → `false`.
  (Must be confirmed by a test: `ctx.path` reaches the hook on passkey sign-in.)
- `hooks.before` guard on passkey management
  (`/passkey/generate-register-options`, `/passkey/verify-registration`, `/passkey/delete-passkey`,
  `/passkey/update-passkey`):
  - user **already has** a passkey → the current session must have `strongAuth` (only a passkey can add,
    rename or remove passkeys);
  - user has **no** passkey yet → the session must be fresh (`freshAge`, 10 min) **and** the request
    must include the current password (checked with the existing verify logic). Google-only accounts:
    fresh session is enough (no password exists).
- `hooks.after`: log `passkey_added` / `passkey_removed` / `passkey_sign_in` to `auth_event`
  (extend the TypeScript type enum in `auth/events.ts`).
- Do **not** add the two-factor plugin (it doesn't cover Google sign-in; passkeys replace it here).

### 3.3 Rate limits (`apps/api/src/middleware/rate-limit.ts`)

- Add to `STRICT_PATHS`: `/api/auth/passkey/verify-authentication`, `/api/auth/passkey/verify-registration`,
  `/api/auth/passkey/generate-register-options`, `/api/auth/passkey/delete-passkey`.
- Add the register/delete paths to `SESSION_PATHS` (also limited per session).
- Check the 10 KB body cap fits WebAuthn responses (they are ~1–3 KB; keep the cap).

### 3.4 Database

- `npm run auth:generate` → updates `src/db/auth-schema.ts` (`passkey` table, `session.strong_auth`).
- `npm run db:generate` → new migration; review the SQL (one new table + one column with default 0).
- `npm run db:migrate:local` only.

### 3.5 Tests

- `strongAuth` sent in any request body (sign-up, update-user, sign-in) is ignored.
- Email/Google sign-in → `strongAuth` false; passkey sign-in → true (WebAuthn verify step mocked or
  driven with a test credential).
- Adding a 2nd passkey from a non-passkey session → 403; first passkey without password → 403;
  first passkey with password from a fresh session → OK.
- Deleting the last passkey only from a passkey session.
- `@simplewebauthn/server` runs in the Workers runtime (the tests prove it).

---

## 4. Phase 3 — frontend (`apps/web`)

- `src/lib/auth-client.ts`: add `passkeyClient()` to `plugins`.
- `routes/auth/sign-in.tsx`: a **"Sign in with a passkey"** button (`authClient.signIn.passkey()`);
  optional browser autofill (`autocomplete="username webauthn"`).
- `routes/auth/account.tsx`: **Passkeys** section — list, add (asks for the password the first time),
  rename, remove; a hint that admins should register **at least 2** (e.g. phone + laptop).
- `components/RequireAuth.tsx` / new `RequireAdmin`: shows admin pages only when `/api/me` says
  `adminActive`; when `role === 'admin'` but not active → "Sign in with your passkey to use admin tools".
  (Display only — the API already refuses.)
- Admin pages live under `/admin/*` routes and are lazy-loaded, so normal users never download them.
- E2E check with Playwright + Chrome's **virtual authenticator** (CDP `WebAuthn.addVirtualAuthenticator`):
  register a passkey, sign out, sign in with it, open an admin page; sign in with password → admin
  page refused.

---

## 5. Phase 4 — hardening

- **One admin prefix:** mount every admin API under `/api/admin/*` (`app.route('/admin', admin)` with
  `requireAdmin` applied once to the whole sub-app). Admin CRUD resources are mounted there too.
- **Admin tables always `access: 'admin'`**, never `public-*` (the CRUD system already refuses
  `cache` on non-public tables).
- **Disable dangerous Better Auth admin endpoints** in `disabledPaths`:
  `/admin/impersonate-user`, `/admin/stop-impersonating`
  (and `/admin/set-user-password`, `/admin/create-user` unless needed).
- **Better Auth's own `/api/auth/admin/*` endpoints** (list/ban/set-role…): only check `role`. Add a
  `hooks.before` guard on `/admin/*` that also requires `isActiveAdmin` (fresh read + `strongAuth`).
- **Admin rate limit:** new binding in `wrangler.jsonc`
  `{ "name": "ADMIN", "namespace_id": "2004", "simple": { "limit": 60, "period": 60 } }`, keyed by
  user id, applied to `/api/admin/*` and `/api/auth/admin/*`; add `ADMIN` to `bindings.ts` and tests.
- **`ADMIN_EMAILS`** stays as the only way to become admin automatically (verified emails only).

---

## 6. Phase 5 — admin audit log

- New table `admin_audit` (`apps/api/src/db/schema.ts`):
  `id`, `actorId`, `action` (`create|update|remove|ban|unban|set_role|revoke_sessions|…`),
  `target` (table/resource name), `targetId`, `changes` (JSON, only changed field **names** and
  non-secret values, capped size), `ip`, `createdAt`; indexes on `(actorId, createdAt)` and
  `(target, targetId)`.
- Written (via `waitUntil`) by:
  - CRUD `afterCreate` / `afterUpdate` / `afterRemove` of admin resources;
  - `hooks.after` on Better Auth `/admin/*` endpoints.
- Kept **longer than 90 days** (e.g. 1 year) — separate cleanup in the daily cron.
- Read-only admin page "Audit log" (paged, newest first).
- Tests: every admin write produces exactly one audit row; normal-user writes produce none.

---

## 7. Cost impact (D1 rows)

| Who / what | Change |
|---|---|
| Visitors and normal users | **none** |
| Admin request | +1 indexed session/user read (fresh check) |
| Admin write | +1 audit insert (~3 rows written with indexes) |
| Passkey sign-in | ~3–4 reads, ~4–5 writes (same as a password sign-in) |
| Rate limits | no D1 (Cloudflare rate-limit bindings) |

Optional saving: do the fresh read only in `requireAdmin` / CRUD admin paths, not for every request
of an admin.

---

## 8. Deploy checklist (done by the owner, not by Claude)

1. Use the **final custom domain first**: passkeys are bound to the domain (`BETTER_AUTH_URL`).
   Passkeys made on `*.workers.dev` will not work on the custom domain later.
2. `npm run db:migrate:remote`, then `npm run deploy`.
3. Set `ADMIN_EMAILS` in Cloudflare (Worker → Settings → Variables).
4. Each admin: sign in (password/Google), add **two** passkeys (phone + laptop), sign out, sign in
   with a passkey, open `/admin`.
5. Lost all passkeys → recovery is manual: delete the user's rows from the `passkey` table in the
   Cloudflare D1 console, then step 4 again.

---

## 9. Later (not in this plan)

- **Cloudflare WAF custom rules** on `/api/admin/*` and `/admin/*` (e.g. allow only some countries,
  block known bots, require a managed challenge). Needs the custom domain (zone).
- **Cloudflare Access (Zero Trust)** in front of `/admin*`, with the Worker verifying the
  `Cf-Access-Jwt-Assertion` JWT — a second, independent login wall.
- **Email step-up code** as a backup way to get `strongAuth` (weaker than a passkey: same inbox as
  the password reset).

---

## 10. Build order summary

| Phase | Content | Can ship alone? |
|---|---|---|
| 1 | `isActiveAdmin`, fresh read, `requireAdmin`, CRUD mapping, `/me.adminActive`, tests | Yes, but locks admin until phase 2 |
| 2 | Passkey plugin, `strongAuth`, management guard, rate limits, migration, tests | With phase 1 |
| 3 | Sign-in button, Passkeys section, `RequireAdmin`, E2E with virtual authenticator | After 2 |
| 4 | `/api/admin` prefix, disabled endpoints, Better Auth admin guard, `ADMIN` rate limit | Any time after 1 |
| 5 | `admin_audit` table, hooks, cleanup, audit page | Any time after 1 |
