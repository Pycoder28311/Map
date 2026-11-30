# 51 — The frontend's data layer on BackendFormat

**Goal:** the app reads and writes through BF's frontend data layer: the typed Hono client (`lib/api.ts`), TanStack Query
(`lib/query.ts`) and `crudClient` hooks (`lib/crud/*`, one line per table in `lib/resources.ts`). Map's own `lib/api/*` and the list
store in `lib/resource/*` go. Map's screens (sidebar, dashboard, workspace panels, article page, boards) stay and are rewired
(B7). Ids become strings everywhere.
**Depends on:** 49, 50. **Blocks:** 52, 53. Merges into the integration branch (in several PRs, §3).
**Not in this plan:** sign-in and account pages (52).

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | `RESOURCE_UI` (`resources.config.ts`) **stays**: each table's screens; its `api` part comes from that table's `crudClient` | the screens are Map's, the data is BF's |
| P2 | Map's behaviours are kept on top of BF's helpers: autosave (`useAutosave`), drafts (BF `draft.ts`), optimistic writes (BF `optimistic.ts`), reorder with fractional keys, Trash | users see no difference |
| P3 | The desktop app: the Hono client's `fetch` adds the bearer token (`session-token.ts`) and omits cookies; base URL = the live site | B4 |
| P4 | Browser storage with old ids (Recent, Saved, attached notes, starters, panes, dashboard columns) is translated **once** through `POST /api/legacy-ids`, then marked done; entries that don't resolve are dropped | 43 P7 |
| P5 | Old URLs (`/article/5`, `#/note:5`) redirect through the same lookup | bookmarks keep working for 60 days |

## 1 — What is replaced

| Map today | BF |
|---|---|
| `lib/api/client.ts` (`createRequest`, `ApiError`) | `lib/api.ts` (typed client) + `lib/crud/request.ts`, `errors.ts` |
| `lib/api/resource.ts`, `comments.ts`, `explore.ts`, `follows.ts`, `images.ts`, `invitations.ts`, `maps.ts`, `messages.ts`, `rights.ts`, `shared.ts`, `users.ts` | `crudClient` per table + typed calls for the non-CRUD routes |
| `lib/resource/listStore.ts`, `ResourcesProvider`, `hooks.ts` (`useResourceList`/`Item`/`Actions`) | TanStack Query cache, `useList`/`useGet`/`useCreate`/`useUpdate`/`useRemove`, `paged-source.ts` |
| `lib/api/mockApi.ts` | BF's `test/fake-api.ts` in tests |

## 2 — Ids as strings

`number` → `string` for every row id (TypeScript lists every place); panel keys (`note:<uuid>`), `link-href.ts` (`ROW_ID` accepts
UUIDs), board node refs, the router's params, sorting by id (never compare ids as numbers: order comes from `position`/`createdAt`).

## 3 — PRs (each one green and usable on the integration branch)

1. Core: typed client, query client, `resources.ts`, desktop bearer, legacy-id translation, `ApiError` codes.
2. Lists and objects: sidebar, dashboard, panels, Create modal, Trash, search, Recent on `crudClient`.
3. Article page: autosave, versions/409, messages, replies, comments, autolinkers, images (`FileUpload`).
4. Boards: map file load/save/branch/copy, attached notes.
5. Social: follows, invitations, collaborators, shared, Explore, profile.
6. Removal of `lib/api/*`, `lib/resource/*` and their tests.

## 4 — Checks

Map's frontend tests rewritten on BF's `test/render.tsx` + `fake-api.ts`; `npm run check`; by hand on local v2: every surface of
`data-config.md`'s surfaces table, a 409 conflict between two tabs, the desktop app.
