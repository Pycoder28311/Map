# 52 — Sign-in and account pages on BackendFormat, in Map's look

**Goal:** the sign-in, sign-up, password reset and account pages, and the guards around pages, are BF's (`apps/web/src/routes/auth/*`,
`RequireAuth`, `Turnstile`, `ResendVerification`, `ClearCacheOnUserChange`, `auth-client.ts`, `passkeys.ts`), styled with Map's
buttons and theme. Map's email-code sign-in is added to BF's sign-in page.
**Depends on:** 46, 51. **Blocks:** 53, 54. Merges into the integration branch.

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
