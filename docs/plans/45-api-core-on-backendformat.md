# 45 — The API core on BackendFormat

**Goal:** the Worker's entry and its middleware become BackendFormat's (`apps/api/src/index.ts`): `/api` base path, config check,
security headers, CSRF, rate limits, one error shape, the page served with its public config, the daily cron. Map's needs are
added on top: the desktop app's CORS and origins, Map's rate limits, a read-only maintenance switch. Map's existing routes are
mounted unchanged under the new core.
**Depends on:** 44. **Blocks:** 46, 48–54.
**Not in this plan:** auth (46), tables and routes (49, 50).
**Status:** done (§3 lists what was done differently from §0–§2, and why). Constraint from the user: Map's tables, links between
them, fields and screens don't change; only the format becomes BackendFormat's.

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | The desktop app is allowed by a new var **`DESKTOP_ORIGINS`** (`tauri://localhost,http://tauri.localhost`); CORS answers **only** those origins, with credentials off (bearer) | the website is same-origin (BF's model needs no CORS); one list for CORS and CSRF |
| P2 | BF's CSRF check (Origin must be the site's) also accepts `DESKTOP_ORIGINS`. **Upstreamed to BF in 47** as an optional switch | generic: any BF site with a native app needs it |
| P3 | The desktop build reads its config from **`GET /api/public-config`** (the same JSON BF writes into `index.html`), cached by the browser 5 min | the desktop build has no Worker to write it into the page |
| P4 | **`MAINTENANCE`** var: `"read-only"` → every non-GET `/api/*` answers `503 MAINTENANCE` with a message; sign-in still works | plan 54's window (B8) |
| P5 | Error codes: BF's set; Map-only codes kept (`CONFLICT`, `UNKNOWN_REFERENCE`, `FILE_VERSION`…) and listed in `packages/shared/src/messages.ts` | the frontend shows one message per code |
| P6 | `setRichTextImageBase()` (a module-level value set on every request) is replaced by passing the allowed image base to the sanitizer | a per-request global in a shared isolate is fragile |

## 1 — Steps

1. `index.ts` takes BF's structure: `new Hono().basePath('/api')`, `checkEnv → secureHeaders → csrf → rateLimit`, `app.onError`,
   `app.notFound`, the chained `routes` with `AppType`, `CrudTables`/`CrudRows`/`CrudOperations`, the default export
   `{ fetch, scheduled }`, `servePage` for every non-`/api` path.
2. Map's routes are mounted inside the chain as they are (`/maps`, `/images`, `/messages`, …, and the `DATA` loop) until 49/50
   replace them. The dev-only `/images/*` route moves to `servePage`'s side (it is not under `/api`) until 50 removes it.
3. `wrangler.jsonc`: BF's `assets` (`binding: ASSETS`, `run_worker_first: ["/*", "!/assets/*", "!/favicon.svg", …]` with Map's
   public files: fonts, pixel assets), `compatibility_flags: ["nodejs_compat"]`, `triggers.crons`, `keep_vars: true`,
   `SECURITY_LOG`, `EMAIL_VERIFICATION` (still `false` here; 46 turns it on), `DESKTOP_ORIGINS`, `MAINTENANCE: ""`.
4. `lib/env.ts` / `middleware/env.ts`: BF's schema + Map's vars and bindings (`IMAGES_URL`, `IMAGES_FOLDER`, `BUCKET`, `BOARDS`,
   `USER_LOOKUP`, `COMMENTS`, `SOCIAL_WRITES`, `DESKTOP_ORIGINS`, `MAINTENANCE`). `WEB_ORIGINS` goes (same origin + P1).
5. `secureHeaders`: check what it sets against Map's needs: images and fonts, TipTap, the desktop app reading `/api` from another
   origin (`Cross-Origin-Resource-Policy` must not block the desktop's image loads; set it per route if needed). No CSP change here.
6. `lib/public-config.ts` + `servePage`: Map's public values (app name, which sign-in methods are on, Turnstile site key later) and
   `GET /api/public-config` (P3).
7. Frontend (same PR, since the shapes change together): `ApiError` reads BF's error body and codes; `CODE_FOR_STATUS` follows;
   the desktop app calls `/api/public-config` at start.

## 2 — Checks

- BF's tests: `app.test.ts`, `env.test.ts`, `public-config.test.ts`, CSRF tests, adapted with Map's vars; new tests: a request from
  `tauri://localhost` passes CORS and CSRF, one from `https://evil.example` is refused (403 `FORBIDDEN_ORIGIN`); `MAINTENANCE`
  blocks a `PATCH` and lets a `GET` and sign-in through.
- Local: the website, the desktop app (`npm run tauri dev`), a map save, an image upload.
- After merge: the live site behaves as before; response headers now include BF's security headers.

## 3 — As built

| # | Plan said | Done | Why |
|---|---|---|---|
| A1 | P1: a new `DESKTOP_ORIGINS` var, CORS only for it | **`WEB_ORIGINS` kept** as the list of other trusted origins (desktop app + local development), for CORS, CSRF and Better Auth | the local website calls the live API from `127.0.0.1:5173`: a desktop-only list would block it. No behaviour change |
| A2 | P2: CSRF also accepts the desktop | BF's check (Origin, then `Sec-Fetch-Site: cross-site`) with `WEB_ORIGINS` trusted too | a cross-site request with no Origin is now refused (new, stricter); trusted ones pass as before |
| A3 | P5: BF's error codes, frontend follows | **Map's codes kept** (`VALIDATION_FAILED`, `INTERNAL`, `details`…); BF's `HttpError` form (an `HTTPException` with `getResponse`) adopted; 4 codes added: `BAD_REQUEST`, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `MAINTENANCE` | the screens read the codes and `details`: **no frontend change at all** |
| A4 | P6: replace `setRichTextImageBase` | **kept** | its value comes from `IMAGES_URL`, the same for every request of a deploy, so requests can't see each other's; plan 50 replaces it with the files address |
| A5 | §1.1: `scheduled` (cron) | **moved to 46** | it deletes security-log rows and unconfirmed accounts: both need 46's tables and auth |
| A6 | §2: BF's own tests (`app.test.ts`, …) | **Map-style tests instead**: `apps/api/src/core.test.ts` (18 tests, the Worker's real `fetch` with stand-in bindings) | BF's tests run in the Workers test runner against BF's own auth (46); they come back with it |
| A7 | — | `BETTER_AUTH_SECRET` keeps "any non-empty value"; Turnstile stays optional | BF requires 32+ characters and Turnstile on a public site: either would stop the live site today. **Both move to 46**, after the secret's length is checked and the Turnstile keys exist |
| A8 | — | Email (`RESEND_API_KEY` + `EMAIL_FROM`) stays **required** | Map always sends confirmation, reset and code emails |
| A9 | — | `MAINTENANCE` is **dashboard-only** (not in `wrangler.jsonc`), with `keep_vars: true` | a value in the file would be written back by every deploy, opening the site mid-switch-over |
| A10 | — | The types: `src/bindings.ts` (BF's `Bindings` + Map's) replaces the generated `CloudflareBindings` in every file | BF's form |

**What changes for users:** nothing visible. On the wire: API answers carry BF's security headers; pages are served
through the Worker (`cache-control: no-cache`, the CSP of `_headers` kept) with an `app-config` tag nothing reads yet; IPv6
clients are rate-limited per /64; sign-in and password actions must be JSON under 10 KB (the app already sends that);
`change-password` and `delete-user` also count 5/min per session; rate-limit counters for `AUTH_EMAIL` (3002) and `ADMIN` (3004)
exist.

**Checks run:** typecheck, lint, build; all tests (the one failure is `buttons.test.ts`, failing the same way on `main`, see 44);
`core.test.ts` 18/18; a local Worker with migrations 0000–0019: a page carries the config tag and keeps its CSP, built files
are served directly, `/api/public-config` answers, sign-up → (confirmed in the local D1) → sign-in → create / list / edit /
delete a project answer the same JSON as before, a validation error keeps its `details`, the desktop origin gets CORS and its
`set-auth-token`. Not run: the desktop app itself.
