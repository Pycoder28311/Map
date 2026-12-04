# 51 — The frontend's data layer on BackendFormat

**Goal:** the app reads and writes through BF's frontend data layer: the typed Hono client (`lib/api.ts`), TanStack Query
(`lib/query.ts`) and `crudClient` hooks (`lib/crud/*`, one line per table in `lib/resources.ts`). Map's own `lib/api/*` and the list
store in `lib/resource/*` go. Map's screens (sidebar, dashboard, workspace panels, article page, boards) stay and are rewired
(B7). Ids become strings everywhere.
**Depends on:** 49, 50. **Blocks:** 52, 53. Merges into the integration branch (in several PRs, §3).
**Not in this plan:** sign-in and account pages (52).
**Status:** built on `backendformat-migration` (§5 lists what was done differently from §0–§3, and why). The app runs on database v2
(local: `npm run dev:api` + `npm run dev:web`); ids are UUID strings everywhere.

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

## 5 — As built

**Kept instead of replaced (§1).** Map's list store (`lib/resource/listStore.ts`, `useResourceList`, `actionsOf`) and its transport
(`lib/api/client.ts` `request`: desktop bearer, `SITE_URL`) stay; TanStack Query and `crudClient` were not brought in. P2 asks for
Map's behaviours to stay exactly (optimistic queue with undo, list patching without reading again, reading only the rest after the
cursor, autosave with drafts and 409s); they are tested here and already speak BF's API (`{items, nextCursor}`, `CONFLICT` details
`version`/`editedBy`). Replacing them would be a rewrite with the same result. `ApiError` codes now are BF's (`NETWORK_ERROR`, a 400
is `VALIDATION_ERROR`). The PRs of §3 became one change on the branch.

**Ids as strings (§2).** Every row id, the social APIs (messages, replies, comments, follows, invitations, rights, shared, explore),
panel keys, `link-href.ts` (`msg` ids and `ROW_ID`: UUIDs), board refs (`ref.id`: string; board files are written as version 3,
version 2 still read, `boardCodec.ts`). Order never compares ids as numbers: `lib/resource/order.ts` `compareIds` compares them as
text, like the server's fixed order (`pinned desc, position asc, id asc`). Board object ids and `attachedNode` stay numbers (they are
the board file's own).

**Parents and attachments.** The parent pair `objectType`/`objectId` became the data config's columns (`projectId`, `folderId`; at
most one set): `lib/resource/parent.ts` (`parentOf`, `parentFields`, `parentFilter`) is the only place that knows the column names;
the app still thinks of a parent as `{ type, id }`. The shared `table.ts` makes the columns from `link.types`/`attach.types`, its zod
checks UUIDs, and `matchesFilter` reads `null` as "has none" (`'none'` is gone). A note's attachment is `attachedMapId` /
`attachedArticleId` / `attachedNode` (`features/notes/attachedNotes.ts`); the API has no list filter for them, so a thing's notes are
taken from the list of every live note on the client.

**Files.** Pictures upload to `POST /api/files` (field `file`, answer `UploadedFile`; `lib/api/images.ts`). Duplicate sends the
source map's UUID (`copyMapFile`).

**Old ids (P4, P5).** `lib/legacyIds.ts` + `features/legacy/LegacyIds.tsx`: before the signed-in frame shows, this browser's Saved,
Recent, the notes connected on this device, the maps without their background and unsaved drafts are translated once per user
(`map:legacy-ids-done:<user>`) through `POST /api/legacy-ids`, 100 keys a request; what does not resolve is dropped; a failure leaves
it all for the next visit. Old workspace addresses (`/workspace?panels=note:5`) are translated when opened
(`features/legacy/useLegacyAddress.ts`, replace navigation). Map never had `/article/5` or `#/note:5` addresses, so only the workspace
form is handled. Starters, dashboard columns and row sorts keep no ids.

**Removed.** `lib/api/mockApi.ts` (+ test), `resources/mock.config.ts`; `RESOURCES` come only from the data config's tables.
`packages/map-shared/src/v2.ts` merged into the shared modules (its test is `social.test.ts`).

**Dev.** `apps/web/vite.config.ts` proxies `/api` to the local API (`http://127.0.0.1:8787`); `API_PROXY=live` (or any address) for
another one.

**Checks.** `npm run typecheck`, `npm run lint` (warnings only, as before), tests: shared 191, API node 68 + workers 246, web 850 +
`legacyIds.test.ts`. Two failures that are not this plan's: `buttons.test.ts` (three `<button>`s in files this plan does not touch)
and the BF tests in `apps/web/test/` (they need a DOM environment: plan 53). On local v2 by request: project → folder → note in the
folder, a note attached to a map node, a picture upload, `/api/legacy-ids`. Still to do by hand in the browser (§4): every surface,
a 409 between two tabs, the desktop app.
