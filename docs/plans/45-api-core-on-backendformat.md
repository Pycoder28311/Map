# 45 — The API core on BackendFormat

**Goal:** the Worker's entry and its middleware become BackendFormat's (`apps/api/src/index.ts`): `/api` base path, config check,
security headers, CSRF, rate limits, one error shape, the page served with its public config, the daily cron. Map's needs are
added on top: the desktop app's CORS and origins, Map's rate limits, a read-only maintenance switch. Map's existing routes are
mounted unchanged under the new core.
**Depends on:** 44. **Blocks:** 46, 48–54.
**Not in this plan:** auth (46), tables and routes (49, 50).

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
