# 52 — Sign-in and account pages on BackendFormat, in Map's look

**Goal:** the sign-in, sign-up, password reset and account pages, and the guards around pages, are BF's (`apps/web/src/routes/auth/*`,
`RequireAuth`, `Turnstile`, `ResendVerification`, `ClearCacheOnUserChange`, `auth-client.ts`, `passkeys.ts`), styled with Map's
buttons and theme. Map's email-code sign-in is added to BF's sign-in page.
**Depends on:** 46, 51. **Blocks:** 53, 54. Merges into the integration branch.
**Status:** built on `backendformat-migration` (§3 lists what was done differently from §0–§2, and why). Two items wait for the live
settings (§3, Open).

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | BF's paths (`/auth/sign-in`, `/auth/sign-up`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/account`); Map's old paths (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`) redirect | template pages, no broken links in old emails |
| P2 | BF's pages keep their logic; only markup classes and Map's components (buttons per `instructions/buttons.md`, fields) change | template merges stay small: the look is in Map's components, the logic in BF's files |
| P3 | Sign-in page: password, **email code** (Map), Google if on, passkey | B5 |
| P4 | The profile page's **Account** section links to `/auth/account` (name, password, devices, passkeys, security log, delete account); `NameForm`/`PasswordForm` go | one place for account settings, as in BF |
| P5 | `RequireAdmin` comes in but no route uses it (B10) | |
| P6 | Texts in `apps/web/src/lib/texts.ts` and `packages/shared/src/messages.ts` (English, as today) | BF's place for wording |

## 1 — Replaced

`pages/SignIn`, `SignUp`, `ForgotPassword`, `ResetPassword`; `features/auth/RequireAuth.tsx`, `GuestOnly.tsx`, `GoogleButton.tsx`;
`lib/auth-client.ts`, `lib/session-token.ts` (BF's auth client + the desktop bearer from 51); `features/profile/NameForm.tsx`,
`PasswordForm.tsx`. `ProfileCircle` and `AppLayout` read the session from BF's `AppProvider`.

## 2 — Checks

- BF's web tests (`app-context`, `admin-status`, `error-page`, `safe-link`) green; new: email-code sign-in form, old path redirects.
- BF's e2e (`npm run e2e -w apps/web`): sign-up with verification, sign-in, passkey; plus email-code sign-in.
- Desktop: sign-in with password and code; passkeys only if 46's spike said yes.

## 3 — As built

**Pages.** `routes/auth/sign-in.tsx`, `sign-up.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `account.tsx` are BackendFormat's,
with their logic (schemas, Turnstile token per try, `ResendVerification`, `safeNext`, `errorMessage` by code) and Map's look
(`AuthLayout`, `TextField`, `Button`/`HoverLink` per `instructions/buttons.md`; `Messages` is red / muted text). Texts:
`lib/texts.ts` (the email code's and the account's new lines added there).
- **Sign-in (P3):** password, **email code** (when the public config's `emailCodes` is on: ask, then type the 6 digits, "send a new
  code", "use the password"), passkey, Google. Default `next`: `/dashboard`.
- **Account (P4):** inside the signed-in frame (navbar + sidebar) at `/auth/account`: name, password (or Map's "email me a link to
  set one" for a Google account), passkeys, devices, security log, sign out, delete. The profile page's **Account** card links there;
  `NameForm` and `PasswordForm` are deleted.
- **Desktop:** no passkey button and no passkey card, no Google (plan 46: the webview); links that come back from emails or Google
  use `appUrl` (the website on the desktop), as Map did.

**Guards and routing.** `components/RequireAuth.tsx` (BF's; shows nothing while the session loads, as Map did) wraps the signed-in
frame; the old addresses (`/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/account`) go to `/auth/…` keeping
`?token=…` (`MovedTo`, `MOVED_AUTH_PAGES` in `components/Routing.tsx`); any unknown address is BF's `NotFound`. Map's 401 handling
(sign out, then the sign-in page) moved out of its old RequireAuth into `features/auth/SignOutOnUnauthorized.tsx`. `GuestOnly` is
gone: a signed-in person who opens `/auth/sign-in` sees the page, as in BF. `RequireAdmin` compiles and no route uses it (P5).

**Auth client.** `lib/auth-client.ts` is BF's (admin, passkey, `strongAuth`, `useSession`/`signIn`/`signUp`/`signOut`,
`captchaHeaders`, `errorMessage`) plus Map's `emailOTPClient` and the desktop bearer (`session-token.ts` kept). `ProfileCircle` and
`AppLayout` read the session with `useSession` (BF's `AppProvider` holds no session: it is the template's example context).

**Different from §1.**
- **No TanStack Query** (docs/plans/51 kept Map's store): the account page reads each list with a small `useLoad` (the same Better
  Auth calls) and the security log with Map's `request` (`GET /api/me/events`, ten at a time). Hence `ClearCacheOnUserChange` is not
  used (there is no query cache to empty; Map's `ResourcesProvider` already starts over per user).
- **Dev config tag:** `vite.config.ts` has BF's `publicConfigInPage` plugin (reads `wrangler.jsonc` + `.dev.vars` through the API's
  `publicConfigFromVars`), so local pages know which options are on; vite runs with `--configLoader runner` (it loads TypeScript
  packages), and the unit tests have their own `vitest.config.ts` so they don't load it.

**Checks.** `npm run typecheck`, lint (warnings only), build. Web: 850 unit tests + the DOM tests (`vitest.dom.config.ts`, jsdom):
BF's `app-context` and `admin-status`, new `auth-sign-in` (code sent, signed in with it, wrong code, codes off) and `auth-moved` (every
old address, token and hash kept): 15 green. `buttons.test.ts` still fails on three files this plan does not touch. BF's
`error-page` and `safe-link` tests need the components and the query cache of plan 53, and come with it; BF's e2e (Playwright) is
not in Map yet (53). Not yet done by hand: the pages in a browser on local v2, the desktop sign-in with password and code.

**Open (plan 46 A3/A4: "52 switches both on").** The pages now send the Turnstile token, so the Turnstile keys can be set; making
them **required** in `apps/api/src/lib/env.ts`, and BF's 32-character `BETTER_AUTH_SECRET` rule, waits until the live keys are set
and the live secret's length is checked (either rule would stop the live Worker at once otherwise).
