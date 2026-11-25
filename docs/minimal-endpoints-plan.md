# Plan: only the necessary endpoints

Status: **built and merged.** Later, the admin part was made smaller still: Better Auth's admin
endpoints and the admin audit log were removed (42 requests now; apps/api/README.md, "Admin").

Differences from this plan, found while building:
- **`/callback/:id` with Google on:** only `/callback/google` answers; any other id is 404 too.
- **The 404s:** switched-off Better Auth endpoints give the API's own `{ code: 'NOT_FOUND' }` 404
  (the check in `src/index.ts` runs first), the same answer as an unknown path.
- **`/verify-password` gone:** it was in the rate limits; the tests now check the password limits on
  `change-password` and `delete-user`.
- **The admin audit test** used `admin/create-user` (now off); it uses `admin/ban-user`.
- **The page tag:** the Worker also strips `ETag` / `Last-Modified` and ignores the browser's
  "if changed since" headers for the page, so a changed setting can't be hidden by a 304.
  `run_worker_first` is `["/*", "!/assets/*", "!/favicon.svg"]` (wrangler refuses `/api/*` next to
  `/*` as redundant). Checked locally: the page keeps every `_headers` header (CSP, HSTS…).
- **Vite:** `vite.config.ts` imports the API's `publicConfigFromVars()`, so `dev` / `build` /
  `preview` run with `--configLoader runner` (the workspace packages are TypeScript). `@types/node`
  added as a dev dependency for `tsconfig.node.json`.
- **Admin status on the site:** when the server answers `ADMIN_REAUTH_REQUIRED`, that session is
  shown as not active even if the site's 60 s copy still says active; a new (passkey) sign-in starts fresh.
- **`crudClient` operations** come only from the API's types (`CrudOperations['name']`, 4th type
  argument): no second list to keep in step. Row types come from `CrudRows` (replaces `AdminRows`).
- **`AppType`** keeps only each table's listed routes too (checked in `test/crud/types.test.ts`).
Goal: this repo is a template used in many projects, so it should answer only what its pages
need. Every endpoint is either **used by the website** or **gone**: unknown paths get the same
404 as missing ones.

Decisions taken (asked and answered):

| Question | Decision |
|---|---|
| Better Auth's unused endpoints | **Add them to `disabledPaths`** (they answer 404 and never reach Better Auth's handlers), plus an **inventory test**: a Better Auth upgrade that adds an endpoint fails the tests until someone decides |
| `GET /api/public-config` | **Removed**: the Worker writes the config **into the page** (`index.html`) when serving it |
| CRUD routes per table | **Every resource must list its `operations`**; the Worker refuses to start without them |
| Demo feature | **Kept, trimmed** to the routes its pages use; it stays the working example |

---

## 0. Ground rules

- **No behaviour change for users:** every page works exactly as now, with fewer requests.
- **Security stays the same or gets stricter.** No check moves from the server to the browser.
- **Local database only** while building; the real one changes only through the deploy after
  merging. This plan needs **no migration**.
- Every phase ends with typecheck, lint, build, all tests and the browser test passing.

---

## 1. Endpoint count: before → after

| Group | Now | After |
|---|---|---|
| Custom routes | 5 | **2** |
| CRUD routes (demo: 4 tables) | 21 | **18** |
| Better Auth (email + Google configured) | 44 | **28** |
| **Total** | **70** | **48** |

With fewer optional features configured, Better Auth answers less, because the routes of a
feature that is off are switched off too:

| Configured | Better Auth | Total |
|---|---|---|
| Email + Google | 28 | 48 |
| Email only | 25 | 45 |
| Google only | 25 | 45 |
| Neither | 22 | 42 |
| **The template without the demo** (email + Google) | 28 | **30** (2 custom + 0 CRUD + 28) |

---

## 2. Better Auth: 44 → 28

### 2.1 Switched off (added to `disabledPaths`, apps/api/src/auth/options.ts)

**Always off: 16 more, 24 with the 8 already off.** No page uses them.

| Endpoint | Why off |
|---|---|
| `/get-access-token`, `/refresh-token` | hand out the user's Google tokens; the site never calls Google for them |
| `/account-info` | Google profile data; not shown |
| `/verify-password` | a "right password?" check that only helps guessing |
| `/link-social`, `/unlink-account` | Google already links at sign-in with a confirmed email; no page connects or disconnects it |
| `/revoke-sessions` | `/revoke-other-sessions` plus `/sign-out` cover it |
| `/passkey/update-passkey` | renaming a passkey: no button for it |
| `/admin/create-user`, `/admin/update-user`, `/admin/remove-user` | powerful admin actions with no page |
| `/admin/get-user`, `/admin/list-user-sessions`, `/admin/revoke-user-session` | the admin page doesn't use them |
| `/admin/has-permission` | for custom permission systems; this one is admin / user |
| `/ok` | a health check nobody calls (see §3.1) |

**Off when the feature isn't configured:**

| Feature | Endpoints |
|---|---|
| Email (`RESEND_API_KEY` + `EMAIL_FROM`) | `/request-password-reset`, `/reset-password` (already), `/reset-password/:token` (new) |
| Google (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`) | `/sign-in/social`, `/callback/:id`, `/error` |

**Paths with a variable part.** Better Auth's `disabledPaths` compares exact paths, so it can't
switch off `/callback/:id` or `/reset-password/:token`. Those two are blocked one step earlier,
in `src/index.ts`: a check in front of Better Auth answers 404 for `/api/auth/callback/*` when
Google is off, and for `/api/auth/reset-password/*` when email is off. All the lists stay in one
place, `auth/options.ts`, as data that `index.ts` reads.

**Honest limit:** these endpoints are still in the Better Auth library's own code. They just
can't be reached. Removing them from the code entirely would mean dropping Better Auth's admin
plugin and writing those actions ourselves, which wasn't chosen.

### 2.2 The 28 that stay (email + Google)

| Purpose | Endpoints | Count |
|---|---|---|
| Sign up / in / out | `sign-up/email`, `sign-in/email`, `sign-out`, `sign-in/social`, `callback/:id` | 5 |
| Passkeys | `generate-register-options`, `verify-registration`, `generate-authenticate-options`, `verify-authentication`, `list-user-passkeys`, `delete-passkey` | 6 |
| Sessions | `get-session`, `list-sessions`, `revoke-session`, `revoke-other-sessions` | 4 |
| Account | `update-user`, `change-password`, `delete-user`, `list-accounts` | 4 |
| Password reset | `request-password-reset`, `reset-password`, `reset-password/:token` | 3 |
| Admin page | `admin/list-users`, `admin/set-role`, `admin/ban-user`, `admin/unban-user`, `admin/revoke-user-sessions` | 5 |
| Google errors | `error` | 1 |

### 2.3 Inventory test (`test/auth-endpoints.test.ts`)

- Lists every endpoint Better Auth defines (`auth.api`), removes the disabled ones, and compares
  the rest with **the exact list above**, for all 4 combinations of email / Google.
- Calls every switched-off endpoint, the two variable-part ones included, and expects 404.
- **A Better Auth upgrade that adds an endpoint fails this test.** Whoever upgrades decides:
  allow it (add to the list) or switch it off. Nothing new is reachable by accident.

---

## 3. Custom routes: 5 → 2

### 3.1 `GET /api/health`: removed

Nothing calls it. To watch the site, an uptime monitor can load the home page `/`. The plan
doesn't keep Better Auth's `/ok` either (§2.1).

### 3.2 `GET /api/public-config`: removed, the config goes into the page

**What it sent:**

| Field | Where it goes |
|---|---|
| `appName`, `email` (on?), `google` (on?), `turnstileSiteKey` | into the page |
| `password.min/max` | **dropped**: the site already has them from `packages/shared` (`PASSWORD_MIN`, `PASSWORD_MAX`) |

**How it gets into the page:**
- **Worker first for pages.** `wrangler.jsonc` → `assets.run_worker_first: ["/api/*", "/*",
  "!/assets/*", "!/favicon.svg"]`. Files (JS, CSS, images) are still served directly, without
  running the Worker. Only the HTML page goes through it.
- **For every non-`/api` request,** the Worker fetches the page from `env.ASSETS`. If it is HTML,
  it adds **one tag** with Cloudflare's `HTMLRewriter`:
  `<script id="app-config" type="application/json">{"appName":…,"email":…,"google":…,"turnstileSiteKey":…}</script>`.
  - `type="application/json"` is data, never run as code, so the page's Content-Security-Policy
    (`script-src 'self'`) needs no change.
  - `<` and `>` in values are escaped (`<`, `>`), so a value can never close the tag.
  - Never a secret, by construction: the tag is built by **one function**,
    `publicConfig(config)` in `src/lib/public-config.ts`, which only reads public fields. A test
    checks the output has no `secret` / `key` values except the Turnstile *site* key.
- **The page keeps its headers** (Content-Security-Policy etc. from `_headers`), and HTML stays
  `no-cache`, so a changed setting shows on the next load. A test checks both.
- **The website** reads it once: `src/lib/app-config.ts` → `appConfig` (parsed from the tag).
  `usePublicConfig()` goes; the 4 auth pages read `appConfig` instead, so one fewer request when
  they open.
- **Development (Vite on port 5173):** a small Vite plugin adds the same tag. It reads
  `apps/api/.dev.vars` and calls the same `publicConfig()` function, so dev and production can't
  drift.

**Cost:** the Worker runs once per page load (navigation). Each run is a few milliseconds, with
0 D1 rows. The JS/CSS files don't run the Worker.

### 3.3 `GET /api/me`: removed, the session already has it

- The site used it for `adminActive` (may use admin tools now) and `passkeySession`.
- Better Auth's `get-session`, which every page already loads, returns everything needed: role,
  ban, `strongAuth`, sign-in time, impersonation.
- **`isActiveAdmin()` moves to `packages/shared`.** The API and the website then use **the same
  rule**. The server stays the judge; the site only uses it to show or hide things.
- **Website:** `useMe()` goes. A new `useAdminStatus()` (from `useSession()`) gives
  `{ adminActive, passkeySession }`. `RequireAdmin`, the account page and the homepage use it.
- **Difference:** `get-session` may come from the 60-second cookie copy, so a role change can
  show up to 60 s late **on screen**. The server re-reads the role on every admin request either
  way (admin.ts), so security doesn't change.
- **Tests** that used `/api/me` to find the user's id use `get-session`.

### 3.4 What stays

| Route | Why |
|---|---|
| `GET /api/me/events` | the security log on the account page |
| `GET /api/admin/audit-log` | the admin audit log |

---

## 4. CRUD: 21 → 18

### 4.1 `operations` is required

```ts
defineResource({
  name: 'demo-tags',
  operations: ['list', 'create', 'update', 'remove'],   // ← required, at least one, no repeats
  …
})
```

- **API:** `crudRoutes()` mounts only the listed routes; the rest answer 404 like any unknown
  path. `defineResource` refuses to start without `operations`, with an empty list, or with an
  unknown name.
- **Website:** `crudClient(name, { operations })` takes the same list (exported from the API
  types), and only gives the hooks for it. For example, no `useItem` / `prefetch` on a table
  without `get`. Using a missing one is a TypeScript error.
- **Children route `GET /<table>/:id/<relation>` is removed.** It answered the same rows as the
  filtered list (`GET /api/demo-notes?projectId=…`), with one extra read.
  - `useChildren()` goes; the project page uses `demoNotes.useList({ projectId })`.
  - `hasMany` relations stay for `?include=`.

### 4.2 The demo, trimmed (18 routes)

| Table | Operations | Routes | Why |
|---|---|---|---|
| `demo-projects` | list, get, create, update, remove | 5 | project page (get), rename, delete |
| `demo-notes` | list, get, create, update, remove | 5 | every page of notes |
| `demo-tags` | list, create, update, remove | **4** | no page opens one tag |
| `demo-announcements` (admin) | list, create, update, remove | **4** | the edit form starts from the row in the table |

The test-only example tables declare their operations too (all 5 where tests use them).

---

## 5. Requests per page, after

| Page | Now | After |
|---|---|---|
| Sign-in / sign-up / forgot password | session + config | **session** |
| Account | session + config + me + events + … | **session + events + …** |
| Admin pages | session + me + data | **session + data** |
| A project's notes | `/:id/notes` | the filtered notes list (cached together with the notes page) |

---

## 6. Tests

| Area | Checks |
|---|---|
| Better Auth inventory | the exact allowed list for each email / Google combination; every other endpoint 404, the 2 variable-part ones included |
| Removed routes | `/api/health`, `/api/public-config`, `/api/me` and every children route → 404 |
| Config in the page | the tag is there with the right values; `<` / `>` escaped; no secrets; the page keeps its CSP and `no-cache`; JS / CSS files don't run the Worker |
| `operations` | missing, empty or unknown → error at startup; unlisted routes → 404; listed ones work |
| Website | `appConfig` read from the tag; `useAdminStatus` matches the server's rule (shared `isActiveAdmin`); `crudClient` hides hooks for missing operations (type test) |
| Browser run | everything as now, plus: no request to `/api/public-config` or `/api/me`; admin pages still ask for a passkey; the project page lists its notes |

---

## 7. Phases

| # | Work | Done when |
|---|---|---|
| 1 | Better Auth: the 16 in `disabledPaths`; Google paths off without Google; `reset-password/:token` off without email; the variable-part check in `index.ts`; the inventory test | inventory test passes |
| 2 | Remove `/api/health`; `publicConfig()` + the page tag (Worker + Vite plugin); `appConfig` in the site; remove `/api/public-config` and `usePublicConfig` | config tests + auth pages work locally |
| 3 | `isActiveAdmin` to `packages/shared`; `useAdminStatus`; remove `/api/me` and `useMe`; tests use `get-session` | admin and account tests pass |
| 4 | `operations` required (API + `crudClient` types); remove the children route and `useChildren`; demo trimmed | CRUD tests pass |
| 5 | Browser run; docs (README endpoint list, `docs/crud.md`, `docs/crud-frontend.md`, `apps/api/README.md`, `docs/request-costs.md`); this plan marked built | everything green |
| 6 | Merge to `main` (asked first) | the deploy succeeded |
