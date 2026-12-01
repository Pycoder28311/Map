# 47 — What BackendFormat's CRUD lacks for Map, built into BackendFormat first

**Goal:** every feature Map's `ownedRepo` has and BackendFormat's `lib/crud` doesn't is designed here, and the **generic** ones are
built **in the BackendFormat repository** (one PR each, with tests and docs), so every site gets them and Map receives them through
`npm run update-template` (B3). Map-only behaviour is listed as hooks and routes for plans 49–50.
**Depends on:** 44 (template link), 46 (auth switches to upstream). **Blocks:** 48–50.
**Not in this plan:** Map's tables themselves (48, 49).
**Status:** built in BackendFormat, PR [Pycoder28311/BackendFormat#2](https://github.com/Pycoder28311/BackendFormat/pull/2) (§4); Map receives it with `npm run update-template` once that PR is merged (start of plan 48).

## 0 — The gaps

| # | Map feature (`ownedRepo`, `access.ts`, `ownedTable`) | BF today | Where it goes |
|---|---|---|---|
| G1 | **Sharing**: rows readable/editable by others with a `reader`/`editor` right; a non-owner's JSON has no owner fields; 404 for no access | `owner` access only | **BF**: access `'shared'` + a `object_right` table + `accessOf()`; `ownerFields`, `editorFields` options |
| G2 | **Public visibility**: `visibility = 'public'` rows readable by anyone signed in | no | **BF**: part of G1 (`visibility` column option) |
| G3 | **Save conflicts**: `version` +1 on content changes, `baseVersion` → 409 `CONFLICT`, `editedByMe` | no | **BF**: `versioned: { fields }` option |
| G4 | **Order**: pinned first, then a fractional `position` key, then id; a new row goes first | lists sort by one column | **BF**: `order: { pinned, position }` list spec (fractional-indexing in `packages/shared`) |
| G5 | **Trash**: `archived` flag, lists filter by it, deleting for good is separate | hard delete only | **BF**: `trash: true` option (`archived` column, `?archived=`) |
| G6 | **List-only columns**: lists leave out heavy fields (`content`, `autolinkers`) | one `columns` set | **BF**: `listColumns` option |
| G7 | **Preview**: first words of the rich text, written with it | `beforeCreate`/`beforeUpdate` hooks exist | **Map** hook (`previewOf`) |
| G8 | **Parent link**: `object_type`+`object_id` (project or folder), children become orphans when the parent is deleted, no cycles | `belongsTo` with real foreign keys | **Map**: two foreign keys `projectId`, `folderId` (`belongsTo`, `linkable: 'owner'`, `on delete set null`, CHECK at most one) + a cycle-check hook for folders |
| G9 | **Attach** (a note on a map, a map node or an article) | — | **Map**: foreign keys `attachedMapId`, `attachedArticleId` (`set null`) + `attachedNode` text; replaces the free pair |
| G10 | **Rights/invitations on several tables** (`object_type`+`object_id`, cleanup triggers) | — | **BF** `object_right` (G1) keeps the pair (no FK can point at five tables); triggers created per shared table by `db:generate` |
| G11 | **Email codes, bearer tokens, desktop origins** (46, 45) | — | **BF** switches: `EMAIL_CODES`, `DESKTOP_BEARER`, `DESKTOP_ORIGINS` |
| G12 | Config-driven tables (`DATA` → table, repo, routes) | explicit `table()` + `defineResource()` | **Map** follows BF (43 P4); field-kind zod helpers (`field.text(200)`…) stay in `map-shared` for the schemas |

Defaults G8 and G9 trade plan 38's "deleting the thing writes nothing in the notes" (U5) for real foreign keys: deleting a map
sets its notes' `attachedMapId` to null (one write per attached note) and the database guarantees no dangling id. **Override if
U5 must stay**: then G9 stays a Map-only free pair with no foreign key.

## 1 — How each BF change is made (in `Pycoder28311/BackendFormat`)

1. A short design in `docs/crud.md` (the option, its index, its cost per request).
2. Code in `apps/api/src/lib/crud/*` and, when it touches the website, `apps/web/src/lib/crud/*`.
3. Test-only tables in `apps/api/test/fixtures/` showing it; tests in `apps/api/test/crud/` (access, cost, indexes, validation);
   `docs/request-costs.md` updated; `npm run check` green.
4. One PR per gap, in this order: G5 → G4 → G6 → G3 → G1/G2/G10 → G11. Each merges to BF `main`.
5. In Map: `npm run update-template`, `npm run check`.

## 2 — Security rules every new option keeps

- The owner/right condition is inside the SQL of every read and write; someone without access gets 404, never 403 (nothing leaks).
- A right is checked with one indexed read (`object_right (resource, row_id, user_id)` unique).
- Clients never send `id`, the owner, `version`, `archived` through create; editors can't send owner fields (403).
- Every new list is an index (`check:indexes`).

## 3 — Done when

BackendFormat has G1–G6, G10, G11 merged with tests and docs; Map is updated from the template and still green.

## 4 — As built (BackendFormat PR #2, one commit per gap)

| Gap | Built as | Differs from §0 |
|---|---|---|
| G5 Trash | table option `trash: 'archived'` + `archived()`: every list hides the Trash, `?archived=true` lists it, the flag is in every list index after the owner, included children in the Trash are left out | — |
| G4 Order | `ListSpec { sort, dir, then }`: a fixed order, mixed directions stored in the index (`…_mixed_idx`), cursor with every key's value, Map's grouped row-value comparison | the request can't change a fixed order (Map's lists never let it) |
| G6 List-only columns | resource option `listColumns` (lists and children included as a list) | positive list (like `columns`), not "omit" |
| G3 Save conflicts | `versioned: { column, fields, editedBy }`; `baseVersion` → 409; the write's WHERE has the version read | `editedByMe` is the site's `serialize` (BF keeps who saved private); not combinable with many-to-many inputs |
| G1/G2/G10 Sharing | `access: 'shared'` + `rights('object_right')` (one table, `WITHOUT ROWID`); readers / editors / `visibility = 'public'` (anyone signed in); `ownerFields`, `editorFields`; `access` in every answer; `accessOf` / `canEdit` | **no triggers**: deleting a row deletes its rights in the same batch; rights given on rows of a deleted account are left pointing at nothing (they match nothing). Editors' writes are re-checked inside the UPDATE |
| G11 Auth switches | `WEB_ORIGINS`, `BEARER_TOKENS`, `EMAIL_CODES` (all off by default); public config `emailCodes` | names: `WEB_ORIGINS` (not `DESKTOP_ORIGINS`: it also serves local development), `BEARER_TOKENS` (not `DESKTOP_BEARER`) |
| G7, G8, G9, G12 | Map's own: plan 49 (preview hook, parent and attach foreign keys, cycle check, explicit resources) | — |

**Added to the same PR for plan 48:** `table()` option `extra` (CHECKs, hand-written indexes), an optional cascade `ref()`
(`notNull: false`), and the index planner letting a mixed-order index serve the owner's foreign key.

**Checks in BackendFormat:** typecheck, lint, build; API tests 258/258 (197 before), website 105/105; every declared list
(trash, mixed order, shared) uses its planned index; the endpoint inventory with codes on; `auth:generate` unchanged with
every plugin on.

**What `npm run update-template` will bring into Map (plan 48):** these features, and conflicts in the files where Map
put its own `Map:` edits in plans 45–46 (`auth/options.ts`, `middleware/csrf.ts`, `rate-limit.ts`, `lib/env.ts`,
`lib/config.ts`, `src/index.ts`, `emails.ts`). Resolution: BackendFormat's version, with Map's switches set in
`wrangler.jsonc` (`WEB_ORIGINS` as today, `BEARER_TOKENS: true`, `EMAIL_CODES: true`) and only what stays Map's own
(its bindings, images, maintenance, `sendOnSignIn`) kept as `Map:` lines.
