# 49 — Map's own tables as BackendFormat resources

**Goal:** projects, notes, folders, articles, maps and layouts are served by BF's CRUD system (`defineResource` + `crudRoutes`),
with the options built in 47; the map board-file routes become a BF-style router; the old generated backend (`ownedTable`,
`ownedRepo`, the `DATA` loop) is removed.
**Depends on:** 48. **Blocks:** 50, 51. Merges into the integration branch.
**Not in this plan:** social tables and files (50), the frontend (51).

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
