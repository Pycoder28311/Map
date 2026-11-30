# 46 — Auth on BackendFormat (passkeys, Turnstile, email codes, desktop tokens)

**Goal:** sign-in runs on BackendFormat's Better Auth setup (`apps/api/src/auth/*`): passkeys, Turnstile, the leaked-password
check, the security log, the admin passkey gate, unused endpoints answering 404, a body limit on auth requests. Map keeps what it has
that BF doesn't: **6-digit email codes** (sign-in only), **bearer tokens** for the desktop app, **email verification required**
(B5). Existing accounts and sessions keep working.
**Depends on:** 45. **Blocks:** 52, 54.
**Not in this plan:** the sign-in and account pages (52).
**Status:** done (§5 lists what was done differently from §0–§4, and why). Map's tables, fields and screens are unchanged.

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | Email codes and bearer tokens are added to BF's `auth/options.ts` as **switches** (`EMAIL_CODES`, `DESKTOP_BEARER`), upstreamed to BackendFormat in 47 | B3: they're generic; in Map they're both on |
| P2 | Only the email-code endpoints Map uses are open (send a sign-in code, sign in with it); every other `email-otp` endpoint is in BF's disabled list | BF's rule: every endpoint is either used or 404 (`test/auth-endpoints.test.ts`) |
| P3 | `BETTER_AUTH_SECRET` **stays the same** | sessions and cookies made before keep working; no one is signed out |
| P4 | Session cookie cache: BF's 30 s (`site.ts`) instead of Map's 5 min | a sign-out, ban or password change applies within 30 s; ≈ 1 session read per active user per 30 s |
| P5 | No admins (B10): `ADMIN_EMAILS` empty; Map's `requireRole('admin')` and `public-admin` access go (unused) | |
| P6 | Turnstile on sign-up, password sign-in, sending a code, and password reset | the four endpoints that bots hammer |

## 1 — Database (one additive migration, `0020_backendformat_auth.sql` on `map-db`)

- `session.strong_auth` (boolean, default false) — set only by a passkey sign-in.
- `passkey` table (Better Auth's).
- `auth_event` table + its two indexes (BF schema); written only when `SECURITY_LOG` is on.
- Nothing is rebuilt or deleted. Generated with `npm run auth:generate` then `npm run db:generate`, read before applying.
  Claude applies it `--local`; you apply it `--remote` before the deploy (export first).

## 2 — Steps

1. `auth/options.ts`, `auth/index.ts`, `auth/events.ts`, `better-auth.config.ts`, `emails.ts`, `lib/email.ts` from BF.
   Map's sign-in-code email is added to `emails.ts`.
2. Switches (P1): `emailOTP({ disableSignUp: true, otpLength: 6, expiresIn: 600 })` sending only `sign-in` codes; `bearer()`
   with `set-auth-token` exposed to `DESKTOP_ORIGINS` only. Bearer requests skip cookie CSRF (no cookie is sent) but keep rate limits.
3. `EMAIL_VERIFICATION: true` in `wrangler.jsonc`. **Before turning it on:** count the accounts with `email_verified = 0` and no
   session: BF's daily job deletes them after 7 days (`site.account.deleteUnverifiedAfterDays`). They are sign-ups that never
   confirmed; the count goes in the PR.
4. Rate limits: BF's `AUTH_STRICT` (per IP) and `AUTH_EMAIL` (per email) cover the code endpoints too.
5. Turnstile (P6): you create a widget in Cloudflare (hostnames: the site's domain, plus the desktop's, see open item 2) and set
   `TURNSTILE_SITE_KEY` (var) and `TURNSTILE_SECRET_KEY` (secret).
6. `test/auth-endpoints.test.ts`: the used list gets the email-code endpoints; the test fails if a Better Auth upgrade adds an
   endpoint nobody listed.

## 3 — Open items

0. **From plan 45 (A5, A7):** BF's `scheduled` cron comes here; and before BF's two env rules are switched on, check that the live
   `BETTER_AUTH_SECRET` has 32+ characters (`openssl rand -base64 32` gives 44; if shorter, set a new one: everyone is signed out
   once) and that the Turnstile keys are set. Then `lib/env.ts` takes BF's `min(32)` and the Turnstile requirement.

1. **Email sender (43 open item 3):** a verified domain in Resend before `EMAIL_VERIFICATION` is on in production; otherwise
   nobody new can confirm an account and no code reaches anyone.
2. **Desktop + Turnstile + passkeys:** the desktop's webview origin (`tauri://localhost` / `tauri.localhost`) may not be accepted by
   Turnstile or WebAuthn. A short spike in this plan checks both; if not, the desktop app signs in with email codes and Google only
   (no passkeys there), and Turnstile is skipped for bearer clients only if the spike shows no other way (written down if so).

## 4 — Checks

- BF's auth tests (sign-up, sign-in, passkey, admin gate, verification, security log on/off, request costs) green with Map's
  switches on; new tests: email-code sign-in works and can't create an account; bearer token sign-in from a desktop origin.
- Local: an account made **before** this plan (in a copy of the database) still signs in with its password and with Google.
- After deploy: an existing session stays signed in.

## 5 — As built

| # | Plan said | Done | Why |
|---|---|---|---|
| A1 | P1: email codes and bearer tokens as BackendFormat switches | **Map's additions inside BF's `auth/options.ts`**, each marked `Map:` (the emailOTP and bearer plugins, 7 unused email-code endpoints off, the code endpoints in the captcha and per-email lists) | upstreaming them as switches is plan 47's job; until then the marks show what to move |
| A2 | P3: same secret, sessions survive | **checked**: a cookie session and a desktop token made by the plan-45 code still sign in on this code (same local D1 after migration 0020) | nobody is signed out by this deploy |
| A3 | P6: Turnstile on sign-up, sign-in, codes, reset | the four (plus BF's passkey options and Google) are in `CAPTCHA_PATHS`, **active only once the keys are set** | Map's pages don't send a Turnstile token until plan 52: **set the keys only with 52**, or sign-in stops |
| A4 | §3.0: BF's 32-character secret and required Turnstile in `lib/env.ts` | **still off** | Turnstile: see A3. The secret: once you confirm the live one has 32+ characters (52 switches both on) |
| A5 | — | Map's behaviour kept where BF differs: passwords **8**+ and names **80** (`site.ts`), a new confirmation link on an unconfirmed sign-in (`sendOnSignIn: true`), the desktop app and local development as trusted origins, Map's email wording and sender ("Map <address>") | the screens expect them |
| A6 | — | Emails now have an HTML version (BF's layout) besides the text | BF's form; same words |
| A7 | — | `deleteUserFiles` waits for plan 50 | Map's images are not in BF's `file` table yet; deleting an account never touched them |
| A8 | — | Better Auth 1.7.7 → 1.7.29 (API and website), `@better-auth/passkey`, the `auth` CLI (`npm run auth:generate`) | BF's versions |
| A9 | — | BF's `scheduled` daily job (from plan 45) and `GET /api/me/events`; `SECURITY_LOG: true` | B5: BF's full set |

**New for users (no screen changes):** unused auth endpoints answer 404; a new password found in a known leak is refused, and
**if the leak service can't be reached, setting a password fails** ("Failed to check password", BF's choice: it never lets an
unchecked password through); a profile image must be an `https://` address (Map's uploads are; **local development's
`http://localhost` images can't be set as an avatar** while `IMAGES_URL` is http); deleting an account with a password needs the
password; sign-in, sign-up, reset and codes are also limited per email (5/min); the security log is written; accounts never
confirmed and never signed in are deleted after 7 days (daily, 03:17 UTC); passkey endpoints exist (no page uses them before 52).

**Database:** `drizzle/0020_backendformat_auth.sql` only adds: tables `auth_event` and `passkey` (with their indexes) and
`session.strong_auth` (default false). **Apply it to production BEFORE this code deploys** (the new code reads `strong_auth`):
```bash
cd apps/api
npx wrangler d1 export DB --remote --output=backup-before-46.sql   # keep it private, out of git
npx wrangler d1 migrations apply DB --remote                        # applies 0020 only
```
Then merge. Plan 43's count query shows how many accounts the daily job will remove (its last line).

**Checks run:** typecheck, lint, build; all tests (the one failure is the existing `buttons.test.ts`); `src/auth.test.ts`:
exactly the endpoints Map uses answer (24 without Google, 27 with), switched-off ones 404 before Better Auth, Map's settings
kept. On a local Worker: the old code's cookie and desktop token still signed in after migration 0020; a switched-off endpoint
404; a sign-in code sent (200) and a wrong one refused; names 80 ok / 81 refused; an https avatar ok, `javascript:` refused;
change password to 8 characters ok, 7 refused (with `PASSWORD_BREACH_CHECK=off`: this sandbox can't reach the leak service);
sign-up, and sign-in refused until confirmed; the security log lists the sign-in; passkey options answer; the daily job removed
only the unconfirmed, never-signed-in account older than 7 days.
