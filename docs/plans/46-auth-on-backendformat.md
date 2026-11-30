# 46 — Auth on BackendFormat (passkeys, Turnstile, email codes, desktop tokens)

**Goal:** sign-in runs on BackendFormat's Better Auth setup (`apps/api/src/auth/*`): passkeys, Turnstile, the leaked-password
check, the security log, the admin passkey gate, unused endpoints answering 404, a body limit on auth requests. Map keeps what it has
that BF doesn't: **6-digit email codes** (sign-in only), **bearer tokens** for the desktop app, **email verification required**
(B5). Existing accounts and sessions keep working.
**Depends on:** 45. **Blocks:** 52, 54.
**Not in this plan:** the sign-in and account pages (52).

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
