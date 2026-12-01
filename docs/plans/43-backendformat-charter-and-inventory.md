# 43 — Moving Map onto BackendFormat: charter, decisions and inventory

**Goal:** Map's backend (and the parts of its frontend that talk to it) is replaced by the **BackendFormat template**
(`Pycoder28311/BackendFormat`): the same folder layout, the same API core, auth, CRUD system, caching, files, checks and
scripts, with Map's own features built on top of it. Map then takes template fixes with `npm run update-template`, like any site
made from BackendFormat. Nothing a user has (accounts, sessions, objects, images, maps, rights, comments) is lost.
**Depends on:** nothing. **Blocks:** 44–54.
**Not in this plan:** any code change. This plan is the decisions, the inventory, the order of the plans and the safety rules.
**Status:** done. The inventory (§2, §3) was checked against the code of `main` at `3304765` (Plan 42's commit): every backend file,
route file, migration with triggers, env variable, rate limit, browser-storage key and id-holding format. Open items (§1) wait on you.

## 0 — The plans

| Plan | What | Merges to | Changes production? |
|---|---|---|---|
| **43** | This charter and inventory | `main` | no |
| **44** | BF folder layout + joining the template's git history; old code moved, not changed | `main` | no (same behaviour; Workers Builds settings change) |
| **45** | API core: BF's `index.ts` pipeline, errors, env, config, public config, security headers, CORS/CSRF for the desktop app, maintenance switch | `main` | yes, invisible to users |
| **46** | Auth: BF's Better Auth setup (passkeys, Turnstile, leaked-password check, security log, admin gate) + Map's email codes, bearer tokens, email verification | `main` | yes (additive migration) |
| **47** | CRUD gaps: Map's features that BF's CRUD lacks, added to **BackendFormat** first (generic) or kept in Map (specific) | BackendFormat `main`, then Map via `update-template` | no |
| **48** | New schema with UUID ids, the data-migration script, rehearsals | integration branch | no (until 54) |
| **49** | Owned tables as BF resources: projects, notes, folders, articles, maps (+ board file routes), layouts | integration branch | no (until 54) |
| **50** | Social routes and files: messages, replies, comments, rights, shared, users, follows, invitations, explore; images → BF files | integration branch | no (until 54) |
| **51** | Frontend data layer: TanStack Query, `crudClient`, typed client; ids become strings | integration branch | no (until 54) |
| **52** | Auth and account UI: BF's pages and guards in Map's look | integration branch | no (until 54) |
| **53** | BF building blocks in Map's look, frontend tests, end-to-end tests | integration branch | no (until 54) |
| **54** | Switch-over (read-only window, new database, deploy), then cleanup and docs | `main` | **yes: the switch** |

```
43 → 44 → 45 → 46 ─────────────┐
            └──→ 47 (BackendFormat) → 48 → 49 → 50 → 51 → 52 → 53 → 54
```

## 1 — Decisions

### Asked and answered

| # | Decision |
|---|---|
| B1 | **Ids become UUIDs** like BackendFormat (text, random, tables `WITHOUT ROWID`). Every live row and every reference to it is rewritten (§3) |
| B2 | **Map joins BackendFormat's git history** (a `template` remote), so `npm run update-template` works |
| B3 | **Generic CRUD features go into BackendFormat first** (sharing, versions, ordering, Trash, list-only columns…) and reach Map through `update-template`. Map-only logic (board files, autolinkers, previews) stays in Map as hooks and routes |
| B4 | **The desktop app (Tauri) keeps working**: bearer tokens, CORS and CSRF for its origins, and a config the desktop build can read |
| B5 | **Sign-in:** BF's full set (passkeys, Turnstile, leaked-password check, security log, admin passkey gate) **plus** Map's 6-digit **email codes**, with **email verification on** |
| B6 | **Images move to BF's files** (`file` table, `FILES` bucket); the image addresses inside notes and articles are rewritten |
| B7 | **Frontend:** BF's **data layer** (TanStack Query, `crudClient`, typed Hono client) and **auth pages/guards** replace Map's; Map's own UI (boards, articles, dashboard, sidebar, `components/ui/resource`) stays and is rewired |
| B8 | **A short read-only window** (≈ 15–30 min, quiet hour) for the switch-over |
| B9 | **Map gets its own rate-limit namespace ids** (never 2001–2004 of the template) |
| B10 | **No admins for now** (`ADMIN_EMAILS` empty: `/api/admin/*` answers 404 to everyone) |
| B11 | **One PR per plan**, reviewed and merged in order |
| B12 | All plans are written first (43–54), reviewed, then code starts with 44 |

### Defaults chosen in these plans (override any of them)

| # | Default | Why |
|---|---|---|
| P1 | **Plans 48–53 merge into an integration branch** (`backendformat-migration`), one PR each; plan 54 merges that branch into `main` in the window | every push to `main` deploys (Workers Builds): a half-migrated schema must never reach production. **Needs your permission to create that branch** (open item 1) |
| P2 | The switch writes a **new D1 database** (`map-db-v2`) built from an export; the old `map-db` is not touched | rollback = point the Worker back at the old database; nothing to undo in the data |
| P3 | Two shared packages: `packages/shared` (`@backendformat/shared`, the template's, plus `site.ts`/`caching.ts`/`messages.ts` choices) and `packages/map-shared` (today's `@map/shared`, same name) | template updates touch only the template's package; the app's imports of `@map/shared` don't change |
| P4 | Map's backend becomes **explicit BF resources** (`table()` + `defineResource()` per table); the generated-from-config backend (`ownedTable`, `ownedRepo`, `DATA` loop in `index.ts`) goes | exact BF. The frontend keeps `RESOURCE_UI` (screens), fed by BF's hooks |
| P5 | Deploys keep **manual migrations until plan 54**; from 54 on, the deploy command applies them (`db:migrate:remote`), as BF does | no surprise migration during plans 44–53 |
| P6 | Google sign-in is **kept as it is** (on when its keys are set), because removing it would lock out Google-only accounts | it was not ticked in the questions: **open item 2** |
| P7 | Old addresses keep working for 60 days: a `legacy_id` table maps old integer ids to new UUIDs (URLs like `/article/5`, browser storage, shared links) | bookmarks and Recent/Saved survive the id change |

### Open items (answer before the plan named)

1. ~~**(before 48)** May I create and push the integration branch `backendformat-migration` (P1)?~~ **Answered: yes.** Created from the head of plans 43–46.
2. ~~**(before 46)** Google sign-in: keep it (P6) or remove it?~~ **Answered: keep it** (on when its keys are set).
3. **(before 46)** `EMAIL_FROM` is `onboarding@resend.dev`, which only delivers to the Resend account's owner: verification links and sign-in
   codes can't reach real users. A verified sending domain is needed before email verification is switched on.
4. **(before 48)** Plan 42 (likes, usage, `0020_likes_and_my_comments.sql`) is written but its server part isn't built. Recommended: build
   it **after** 54, in BF style, so it isn't written twice.
5. **(before 54)** How many users and rows are live: it sets the window's length and the import method. Read-only, costs about
   one read per row counted; run it in `backend/` (in `apps/api/` after plan 44) and paste the result in the PR or the chat:
   ```bash
   npx wrangler d1 execute map-db --remote --command "SELECT 'user', count(*) FROM user UNION ALL SELECT 'session', count(*) FROM session UNION ALL SELECT 'projects', count(*) FROM projects UNION ALL SELECT 'notes', count(*) FROM notes UNION ALL SELECT 'folders', count(*) FROM folders UNION ALL SELECT 'articles', count(*) FROM articles UNION ALL SELECT 'maps', count(*) FROM maps UNION ALL SELECT 'layouts', count(*) FROM layouts UNION ALL SELECT 'images', count(*) FROM images UNION ALL SELECT 'object_rights', count(*) FROM object_rights UNION ALL SELECT 'follows', count(*) FROM follows UNION ALL SELECT 'invitations', count(*) FROM invitations UNION ALL SELECT 'messages', count(*) FROM messages UNION ALL SELECT 'message_replies', count(*) FROM message_replies UNION ALL SELECT 'comments', count(*) FROM comments UNION ALL SELECT 'unverified, never signed in', count(*) FROM user WHERE email_verified = 0 AND id NOT IN (SELECT user_id FROM session)"
   ```
   The last line is also the number plan 46 needs (accounts the daily clean-up would delete).

## 2 — Inventory: every backend part and where it goes

| Map today | BackendFormat equivalent | Plan | Notes |
|---|---|---|---|
| `backend/` | `apps/api/` | 44 | moved first, rewritten 45–50 |
| `app/` (+ `src-tauri`) | `apps/web/` (+ `src-tauri`) | 44 | |
| `packages/shared` (`@map/shared`) | `packages/map-shared` (same name) + BF's `packages/shared` | 44 | P3 |
| `src/index.ts` (CORS, CSRF, rate limit, auth, DATA loop, routes, errors) | `apps/api/src/index.ts` (basePath `/api`, `secureHeaders`, `servePage`, `scheduled`) | 45 | CORS for desktop added |
| `middleware/env.ts`, `lib/env.ts`, `lib/config.ts` | same files in BF | 45 | Map's vars added |
| `middleware/csrf.ts` | BF `csrf.ts` (one origin) | 45 | + desktop origins |
| `middleware/rate-limit.ts` | BF `rate-limit.ts` | 45 | + `USER_LOOKUP`, `COMMENTS`, `SOCIAL_WRITES` |
| `lib/errors.ts` (`INTERNAL`, …) | BF `lib/errors.ts` (`INTERNAL_ERROR`, …) | 45 | frontend `ApiError` follows |
| `auth.ts` (emailOTP, bearer, admin) | `auth/index.ts`, `auth/options.ts`, `auth/events.ts` | 46 | email codes + bearer added (47 upstreams them as switches) |
| `db/auth-schema.ts` | BF's (adds `session.strong_auth`, `passkey`) + `auth_event` | 46 | additive migration |
| `lib/crud.ts` (`crudRoutes`, `Repo`, guards) | `lib/crud/*` (`defineResource`, `crudRoutes`) | 47–50 | |
| `lib/ownedTable.ts`, `lib/ownedRepo.ts`, `lib/sort.ts` | `table()`, `lists`, BF repo + new generic features | 47, 49 | ordering, Trash, versions → BF |
| `lib/access.ts` (sharing) | new BF "shared" access | 47 | generic |
| `lib/relations.ts`, `lib/pagination.ts`, `lib/validate.ts` | BF `relations.ts`, `pagination.ts`, zod `.strict()` | 49 | |
| `db/schema.ts` (13 tables, triggers) | BF `schema.ts` with UUIDs | 48 | |
| `drizzle/0000–0019` | a fresh `0000_baseline` in `map-db-v2` | 48 | old history stays with the old database |
| `resources/maps` (R2 board file, branches, copy) | `routes/map-files.ts` + `resources/maps.ts` | 49 | |
| `resources/images` (R2 `growme-images/map/`) | BF `routes/files.ts`, `resources/files.ts` | 50 | B6 |
| `resources/messages`, `comments`, `rights`, `shared`, `users`, `follows`, `invitations`, `explore` | `resources/*.ts` + `routes/*.ts` | 50 | |
| `emails.ts`, `lib/email.ts` | BF's | 46 | Map's sign-in code email added |
| `wrangler.jsonc` | BF's, with Map's names, buckets, new rate-limit ids | 44, 45 | B9 |
| tests (`vitest`, `node:sqlite`) | BF tests (Workers runtime, throw-away D1) | 49, 50 | |
| `app/src/lib/api/*`, `lib/resource/*` | `apps/web/src/lib/api.ts`, `lib/crud/*`, `lib/resources.ts` | 51 | |
| `app/src/lib/auth-client.ts`, `session-token.ts`, `features/auth/*`, `pages/SignIn…` | BF `auth-client.ts`, `routes/auth/*`, `RequireAuth`, `Turnstile`… | 52 | |
| `COMMANDS.md`, `instructions/*` | BF `README.md`, `docs/*`, `add-table` skill | 54 | |

## 3 — Everything that holds an id (rewritten in plan 48)

| Where | Example | How |
|---|---|---|
| Primary keys of Map's 13 tables (projects, notes, folders, articles, maps, layouts, images, object_rights, follows, invitations, messages, message_replies, comments) | `projects.id = 5` | new UUID per row, `legacy_id` keeps old → new |
| Parent of a row | `object_type='folder', object_id=5` | becomes real foreign keys (47 decides) |
| What a note is attached to | `attached_type='map', attached_id=5` | same |
| Branches | `maps.branch_of`, `maps.forked_from` | mapped |
| Rights and invitations | `object_rights.object_id`, `invitations.object_id` | mapped, triggers recreated |
| Messages, replies, comments | `article_id`, `message_id`, `parent_id` | mapped |
| Layouts' panes | `panel_a = 'note:5'` | text rewritten |
| Article HTML links | `#mapl:k=object&…&id=5`, `#mapl:k=msg&id=12` | text rewritten; `link-href.ts` accepts UUIDs |
| Image addresses in HTML | `https://images.testingggg.lol/map/img/<uuid>.jpg` | rewritten to the new file address |
| Autolinkers JSON (`articles.autolinkers`) | each rule's `link` is a `#mapl:` href with an object id | rewritten like the HTML links |
| Infobox JSON (`articles.infobox`) | `image` items hold an image address (no object id) | address rewritten (B6) |
| Map board files in R2: a node's `ref` | `ref: { type: 'articles', id: 5 }`, **written as a binary integer** by the codec | **the codec needs a new file version** (3) with a text id; every file decoded, rewritten, re-encoded to a new key |
| Map board files: a node's sidebar links | `{ to: 'sidebar', id: 'article:5' }` (a panel key, text) | rewritten |
| Map board files: a node's article text and infobox | HTML with `#mapl:` links and image addresses | rewritten like articles |
| Map board files: node ids and board links | `{ to: 'board', id: 3 }` | **unchanged**: ids inside one board, not rows |
| Browser storage | `map:saved`, `map:following`, Recent, starters, `sidebar:pinned`, `workspace:split`, dashboard columns, autosave drafts (panel keys and ids) | rewritten once by the app through `legacy_id` (51) |
| URLs, bookmarks, shared links | the workspace URL's panel keys (`note:5`), list pages | redirected through `legacy_id` for 60 days |

The board codec lives in the app (`app/src/features/board/boardCodec.ts`, with `types.ts`), so plan 48 first moves it (pure code,
no React) into `packages/map-shared`, where the migration script and the app both import it.

## 4 — Safety rules (every plan)

- Claude never runs anything with `--remote` and never `db:migrate:remote`; production commands are written in the plan for you to run.
- Before every step that changes production: a D1 export kept off git, and the Time Travel time noted (README "Backups").
- No secret in git or in a plan: secrets are named, never written (`.dev.vars`, Worker Settings → Variables and Secrets).
- Every PR: `npm run check` (typecheck + lint + tests) and `npm run build` pass; BF's own tests stay green (auth endpoints,
  CSRF, request costs, indexes).
- Every user-facing behaviour that changes is listed in the PR, with how to check it.

## 5 — Done when

- Map's repository is BackendFormat plus Map's own files, and `npm run update-template -- --check` works.
- All accounts, sessions, objects, rights, comments, invitations, follows, images and board files are on `map-db-v2` and the `FILES`
  bucket, with counts equal to the old ones and no dangling id.
- The website and the desktop app work signed in and signed out; old links redirect.
- `backend/`, `ownedTable`/`ownedRepo`, `lib/api/*`, the old image routes and the GrowMe bucket binding are gone; docs describe the
  new commands.
