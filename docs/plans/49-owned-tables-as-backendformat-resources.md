# 49 — Map's own tables as BackendFormat resources

**Goal:** projects, notes, folders, articles, maps and layouts are served by BF's CRUD system (`defineResource` + `crudRoutes`),
with the options built in 47; the map board-file routes become a BF-style router; the old generated backend (`ownedTable`,
`ownedRepo`, the `DATA` loop) is removed.
**Depends on:** 48. **Blocks:** 50, 51. Merges into the integration branch.
**Not in this plan:** social tables and files (50), the frontend (51).
**Status:** built on the integration branch (§5 lists what was done differently from §0–§4, and why). Map's tables, fields and
screens are unchanged.

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | API paths stay (`/api/projects`, `/api/notes`, …); filters change to the new columns (`?projectId=`, `?folderId=`, `?archived=`, `?attachedMapId=`) | fewer frontend changes |
| P2 | `operations` list only what the pages use (all five for these six tables; layouts without `get`) | BF rule: everything else is 404 |
| P3 | Caching: none of them `'edge'` (shared and private rows) — all `'react'` (the default) | 'edge' is only for public data read a lot (`caching.ts`) |
| P4 | `legacy_id` lookup: `POST /api/legacy-ids { keys: ['article:5', …] }` → new ids, **only for rows the caller may read**; removed after 60 days | URLs and browser storage (43 P7) without leaking ids |

## 1 — Per table

| Table | Resource options | Map hooks |
|---|---|---|
| projects | shared, visibility, versioned, order, trash, `listColumns` without `content` | preview |
| notes | shared, versioned, order, trash, parent FKs, attach FKs, `listColumns` without `content` | preview; attach target must be readable |
| folders | shared, visibility, versioned, order, trash, parent FKs | folder cycle check |
| articles | shared, visibility, versioned, order, trash, parent FKs, `listColumns` without `content`/`autolinkers`, `editorFields: ['autolinkers']` | preview |
| maps | shared, visibility, order, trash; file columns not writable by clients | `afterRemove` deletes the board file |
| layouts | owner, trash, newest first | — |

Each: zod schemas in `packages/map-shared/src/<table>.ts` (`.strict()`, built from the field-kind helpers), `resources/<table>.ts`,
a line in `resources/index.ts`, a `.route()` and a `CrudTables` entry in `index.ts`, its entry in `caching.ts` if not default.

## 2 — Map board files (`routes/map-files.ts`)

`GET /api/maps/:id/file`, `PUT /api/maps/:id/file?baseVersion=`, `POST /api/maps/:id/branches`, `POST /api/maps/:id/file/copy`,
same behaviour as plan 38 (new key per save, version check, old key deleted after success), with BF's access check (G1:
readers read, editors save) and BF's error shape. The `BOARDS` bucket stays private.

## 3 — Removed

`lib/ownedTable.ts`, `lib/ownedRepo.ts`, `lib/ownedRepo.suite.ts`, `lib/sort.ts`, `lib/access.ts`, Map's `lib/crud.ts`, the `DATA` loop;
`data.config.ts` keeps only what the frontend still reads (fields for forms) until 51 decides.

## 4 — Checks

- Map's `ownedRepo.suite.ts` cases rewritten as BF tests (Workers runtime): someone else's row is 404, a reader can't save, an editor
  can't move the owner's row, `baseVersion` conflict is 409, a new row goes first, Trash lists, a deleted folder's children become
  orphans, a folder can't go into its own child, previews follow content.
- `check:indexes`, `request-costs` (reads/writes per request written in `docs/request-costs.md`), `npm run check`.

## 5 — As built

**Where things are:**
- `apps/api/src/db/schema.ts` is database v2 (was `schema.v2.ts`); `drizzle.config.ts` writes to `drizzle-v2/` (`npm run db:generate`:
  no change against plan 48's baseline). `drizzle/` stays as the old database's history, which the move's rehearsal uses.
- `wrangler.jsonc`: the `DB` binding is `map-db-v2` with `migrations_dir: drizzle-v2` and an **all-zero `database_id`** on purpose:
  the database doesn't exist until the switch-over (54 creates it and puts its id there), and until then a `--remote` command fails
  instead of reaching the live `map-db`. `main` is untouched and still deploys the old code.
- `apps/api/src/resources/{projects,notes,folders,articles,maps,layouts}.ts` (one `defineResource` each) and `resources/objects.ts`
  (what they share: owner fields, preview, first position, one parent at a time, folder cycle check, the JSON's `editedByMe`, the
  invitations deleted with a row). Their zod schemas: `packages/map-shared/src/<table>.ts` and `objects.ts`, built from each field's
  rule in `data.config.ts`, so the app and the API check the same rules.
- `apps/api/src/routes/map-files.ts` (§2) and `routes/legacy-ids.ts` (P4, zod in `map-shared/src/legacyIds.ts`).
- Removed from the Worker: Map's `lib/crud.ts`, `ownedRepo`, `ownedTable`, `access`, `sort`, `pagination`, `relations` and the `DATA`
  loop in `index.ts`.

**Different from the plan, and why:**
- **The plan-50 routes are parked.** Sharing, messages, replies, comments, people, follows, invitations, Explore and images were
  written on the old integer-id tables and the old generic backend. Rewriting them is plan 50; keeping them running on the old schema
  next to v2 was not possible (one `DB` binding). They are in `apps/api/parked/` (with that backend and the old `schema.ts`), not
  mounted, built or tested, so on the integration branch those routes answered 404 until plan 50 (done: plan 50 §4). The `/images/*` local route and the
  sanitizer's image base stay as they were (50 moves them to files).
- **Four generic additions went to BackendFormat first** (B3; on PR Pycoder28311/BackendFormat#2, merged here like plan 47's):
  `serverFields` (columns only hooks write: the preview), the versioned 409's `details` (the version and the saver's name: the app's
  conflict banner shows who saved, as before), `removeWith` (rows deleted in the same batch as a removed row: the invitations), and
  the remove hooks getting the whole stored row (a map's file key, which is never sent). BF's test fixtures' rights table is now
  `example_right`, so a site's own `object_right` can exist next to it.
- **Parents are two ids** (`projectId` / `folderId`, plan 48), checked by BF's `belongsTo` (`linkable: 'owner'`: the caller's own
  project or folder). Setting one clears the other. Deleting a project or folder leaves its rows without a parent (the foreign keys:
  set null), which replaces `orphanChildren`.
- **What a note is about** is three fields sent together (`attachedMapId`, `attachedArticleId`, `attachedNode`): a map must be the
  caller's (`belongsTo`), an article one they may read (one read, like before). Deleting the map or article clears the note's link
  (plan 47 G9) where before the note kept a dangling one.
- **Maps are versioned on their title**, as the old shared tables were (the plan's table left it out); the file has its own version.
- **An editor's save without `baseVersion` is accepted** (BackendFormat's rule); before, it was refused with 400. The app always sends
  it, so nothing the app does changes.
- **The visibility is a field of the owner's PATCH** (`ownerFields`), besides the privacy panel's route (50).
- **Error codes:** the CRUD system's `VALIDATION_ERROR`, `INVALID_REFERENCE`, `ALREADY_EXISTS`, `HAS_RELATED_ITEMS` are in
  `map-shared/src/errors.ts`; a 404's message is `Not found.` (BackendFormat's).
- **Tests in the Workers runtime are back** (`vitest.config.ts`, `npm run test:workers`): BackendFormat's CRUD tests (`test/crud`,
  166) and Map's (`test/map`, 22: the `ownedRepo.suite.ts` cases, the file routes, legacy ids, request costs). BackendFormat's other
  template tests (`test/*.test.ts`) expect a site without email, which Map always has: they come back with 50 (uploads) and 52 (auth
  pages). `npm test` in `apps/api` runs the Node tests, then the Workers tests; `npm run check:indexes` is the index check.
- **Request costs** are in `docs/request-costs.md` ("Map's tables").

**Checks:** API Node tests 68, Workers tests 188 (166 BackendFormat + 22 Map), map-shared 189, website 849 of 850 (the one failure is
on `main` too: three Map files in the buttons test); typecheck (Worker, Node and test configs), lint (no new warnings), build.
