# Plan: reusable CRUD system

Status: **built** on `main` (phases 1–7). How to use it: [docs/crud.md](crud.md).
Decisions taken: example tables are **test-only** (`apps/api/test/fixtures`); the security log on
account deletion stays as it is (auth unchanged); pages default 20, max 100.
Goal: one shared, secure way to add tables and their API with the least code, and the fewest
D1 reads and writes per request.

---

## 0. Ground rules for building it

- **No real database requests.** All work and tests use the local D1 (`wrangler dev`, `--local`,
  the Vitest Workers runtime). Never run `db:migrate:remote` or anything with `--remote` while
  building. Migrations reach the real database only when this branch is merged into `main` and the
  Cloudflare deploy runs.
- **Auth stays separate.** The CRUD system reads "who is the user" from the existing session
  middleware; it never touches the `user`, `session`, `account`, `verification` tables directly and
  never exposes them through CRUD routes.
- Every phase ends with typecheck, lint, build and tests passing before the next one starts.

---

## 1. Requirements (what was asked for)

1. **5 reusable functions** for every table: `list`, `get`, `create`, `update`, `remove`
   (originally "4"; read splits into list + get).
2. **Security first.**
3. **Minimum code changes** to add a table (see §5).
4. **Connection types inside the same functions:** one-to-many, one-to-one, many-to-many
   (junction table) — correct and secure, including **when no connection exists**.
5. **Minimum D1 reads and writes**, with indexes.
6. **Read only the children of one parent ID** efficiently (`/projects/:id/notes`).
7. **Indexes defined very easily**, with the least code, by declaring which queries a table allows.
8. **Pages:** first 20 rows, "Next" loads the next 20, and so on.
9. **Custom checks before a request and custom response handling** per table / per operation,
   passed as arguments — secure and professional.
10. **Low CPU per request.**
11. **File rows connected to real R2 files** (deleting the row deletes the file). *Out of scope for
    this plan* — see §12.
12. **Documented changes** for: remove a table, add a field, remove a field, edit a field (§10).
13. **Auth separate** from CRUD (§7).

---

## 2. Structure

```
apps/api/src/
├── lib/crud/
│   ├── table.ts        table(), junction(), id(), ownerId(), ref(), createdAt(), updatedAt()
│   │                   — builds Drizzle tables AND their indexes from `lists`
│   ├── define.ts       defineResource(): the config type each table fills in; checked at startup
│   ├── access.ts       access policies, owner condition, `linkable` checks for relations
│   ├── pagination.ts   cursor pages: ?limit (max 100) &cursor → { items, nextCursor }
│   ├── query.ts        parses ?sort, filters, ?include against the table's allow-lists
│   ├── relations.ts    belongsTo · hasOne · hasMany · manyToMany: includes, link checks, diffs
│   ├── repo.ts         the 5 functions (validation, hooks, owner WHERE, batch, RETURNING, serialize)
│   ├── routes.ts       crudRoutes(resource): GET / · GET /:id · POST / · PATCH /:id · DELETE /:id
│   │                   + nested children (GET /parents/:id/children); chained for the typed client
│   ├── errors.ts       typed errors + D1 constraint errors → 409 (unique, restrict)
│   └── stats.ts        dev only: logs rows_read / rows_written per request
├── resources/<table>.ts   one defineResource({...}) per table
├── db/schema.ts           tables (with `lists`) + auth tables
└── index.ts               one .route('/x', crudRoutes(x)) line per table

packages/shared/src/<table>.ts    zod create/update schemas (.strict()), also used by React
apps/api/test/crud/indexes.test.ts npm run check:indexes — EXPLAIN QUERY PLAN for every declared list
apps/api/test/crud/*.test.ts      security + correctness tests (local Workers runtime)
docs/crud.md                      the how-to guide (written in phase 7)
```

---

## 3. The shared pieces

### 3.1 Table helpers (`table.ts`)

```ts
export const note = table('note', {
  id: id(),                                       // UUID text primary key
  userId: ownerId(),                              // FK → user.id, onDelete cascade
  projectId: ref(() => project.id, 'set null'),   // optional link
  title: text('title').notNull(),
  createdAt: createdAt(),
}, {
  owner: 'userId',
  lists: [
    { sort: 'createdAt' },                        // GET /notes
    { filter: ['projectId'], sort: 'createdAt' }, // GET /notes?projectId=… and /projects/:id/notes
  ],
  unique: [['userId', 'title']],                  // optional
})
```

Index rules applied automatically:
- column order: owner → equality filters → sort column → `id` (cursor tie-break)
- every foreign key indexed unless an existing index already starts with it
- duplicate / prefix indexes removed (fewer indexes = fewer writes)
- predictable names: `<table>_<col>_<col>_idx`
- `junction(a, b)`: composite primary key `(aId, bId)` + reverse index `(bId)`

### 3.2 Resource config (`define.ts`)

```ts
export const notes = defineResource({
  table: note,
  access: 'owner',                     // required, no default
  create: createNoteSchema,            // zod .strict(): the ONLY writable fields
  update: updateNoteSchema,
  columns: { id: note.id, title: note.title, projectId: note.projectId, createdAt: note.createdAt },
  relations: { /* §4 */ },
  includable: ['project', 'tags'],
  middleware: { all: [], create: [] }, // Hono middleware per table / operation
  hooks: { beforeCreate, beforeUpdate, beforeRemove, afterCreate, afterUpdate, afterRemove },
  serialize: (row, ctx) => row,        // the ONE output shaper (list, get, create, update, includes)
})
```

Sortable / filterable values come from the table's `lists` — no separate list to keep in sync.

### 3.3 Access policies (`access.ts`)

| Policy | Read | Write |
|---|---|---|
| `owner` | signed in, own rows only | signed in, own rows only |
| `public-read` | anyone | admins only |
| `public-owner` | anyone | signed in; change only own rows |
| `admin` | admins only | admins only |

### 3.4 Execution order of every request

```
global: checkEnv → secureHeaders → CSRF → rate limit
→ session (existing optionalAuth / requireAuth)        ← auth part
→ table / operation middleware
→ access policy                                        ← built in, always
→ zod validation (.strict)                             ← built in, always
→ before hook (can only add restrictions / change input)
→ protected fields re-applied (id, userId from session) ← built in, always
→ D1 query with the owner condition in the WHERE       ← built in, always
→ after hook (side effects; best-effort ones via waitUntil)
→ serialize → JSON
```

---

## 4. Relations

| Kind | Declared as | Foreign key lives on | onDelete (typical) |
|---|---|---|---|
| many-to-one / one-to-many | `belongsTo` / `hasMany` | the "many" side | `cascade` or `set null` |
| one-to-one | `hasOne` | the other table, with UNIQUE | `cascade` |
| many-to-many | `manyToMany` | a `junction()` table | `cascade` both sides |

Rules:
- **Reading (`?include=`):** allow-listed names, 1 level deep, limit per `hasMany`/`manyToMany`
  (e.g. 20), one Drizzle relational query (no N+1). Each related table uses **its own** access
  rule and `columns`.
- **Writing links:** every `projectId` / `tagIds` is checked against the related table's
  `linkable` rule (`owner` | `public` | `admin`). Same 400 for "doesn't exist" and "not yours".
- **Update semantics:** field missing = no change · `null` = remove the link · `[]` = remove all
  · value = check, then set / replace (many-to-many: **diff** — insert added, delete removed).
- **Atomic:** multi-table writes in one `db.batch()`; ids generated in code so junction rows fit
  in the same batch.
- **No connection:** single link → `null`, lists → `[]`, never 404. Links the user can't see are
  shown as `null` / left out.
- **Delete:** `restrict` violations → 409 "Has related items".

---

## 5. Adding a table (the target workflow)

1. `db/schema.ts`: the table with `table()` + its `lists`.
2. `packages/shared`: create / update zod schemas (`.strict()`).
3. `resources/<table>.ts`: one `defineResource({...})`.
4. `index.ts`: `.route('/x', crudRoutes(x))`.
5. `npm run db:generate` (local only), `npm run check:indexes`, `npm test`, commit.

---

## 6. Reads, writes and CPU targets

Per request, for one owned table with **k** extra indexes and **n** rows per page:

| Function | Rows read | Rows written |
|---|---|---|
| list | ≈ n + 1 | 0 |
| get | 1 | 0 |
| create | 0 (+1 per link checked) | 1 + k |
| update | 1 | 1 + changed indexes, **0 if nothing changed** |
| remove | 1 | 1 + k (+ cascaded children) |

Techniques: cursor pagination (no `OFFSET`, no `COUNT`), `LIMIT n+1`, owner condition in the same
WHERE, `RETURNING`, skip no-op updates, diff many-to-many, only declared indexes, cached public
reads (`Cache-Control`). CPU target: the pipeline itself well under 1 ms; no D1 query per row in
`serialize`. Verified with `stats.ts` (dev) and `check:indexes`.

---

## 7. Auth integration

- The CRUD system uses the existing `optionalAuth` / `requireAuth` / `requireRole('admin')` from
  `middleware/auth.ts`. The user comes only from the signed session cookie.
- Owner condition in every get / update / remove WHERE; `userId` always from the session on create.
- **Cascade on account deletion:** `ownerId()` = FK `user_id → user.id` with `onDelete: 'cascade'`,
  so D1 deletes the user's rows (and their junction rows) in the same delete. Rows that only point
  to a user use `set null`; rows that must survive use `restrict` (deletion refused → handle first).
- Cost of deleting a user grows with their data (≈ 1 write + 1 per index per child row).
- Better Auth `beforeDelete` / `afterDelete` hooks for extra checks or cleanup.

---

## 8. Security checklist (each item gets a test)

- [ ] Access policy required; unknown policy = startup error
- [ ] Owner condition in every read/update/delete; other users' rows → 404
- [ ] `userId`, `id`, timestamps never writable (zod `.strict()` + re-applied after hooks)
- [ ] Unknown fields → 400; unknown sort/filter/include → 400
- [ ] Returned columns explicit; a new column is never exposed by accident
- [ ] Link checks for every relation write; same error for "missing" and "not yours"
- [ ] `?include=` uses the related table's access rule and columns
- [ ] Limits: page max 100, `tagIds` max, included children max
- [ ] Atomic batches; constraint errors → clean 409, no SQL in responses
- [ ] Hooks can't skip built-in checks
- [ ] CSRF / rate limits / JSON-only already apply (global middleware)

---

## 9. Tests (local Workers runtime, local D1 only)

- `test/crud/access.test.ts` — each policy, anonymous / user / other user / admin
- `test/crud/validation.test.ts` — strict schemas, protected fields, unknown params
- `test/crud/pagination.test.ts` — 20 per page, next / last page, tampered cursor
- `test/crud/relations.test.ts` — all three kinds, no-connection shapes, link checks, diffs, cascade
- `test/crud/hooks.test.ts` — before/after/serialize, hooks can't bypass rules
- `test/crud/cost.test.ts` — rows read/written per function stay within §6 targets
- `scripts/check-indexes.ts` — no declared list does a full table scan

Example tables used only in tests (decide in §13): `project` (one-to-many with `note`),
`tag` + `note_tag` (many-to-many), `note_settings` (one-to-one).

---

## 10. Changing tables later (documented in docs/crud.md)

| Change | Steps | Commits |
|---|---|---|
| Add a field | schema (nullable or default) → zod → `columns` → `lists` if filtered/sorted → `db:generate` | 1 |
| Remove a field | 1st: remove from zod, `columns`, `lists`, hooks, React · 2nd: schema → `db:generate` | 2 |
| Rename (code only) | `newName: text('old_name')` | 1, no migration |
| Rename (database) | change the column name; choose "rename" in drizzle-kit | 2 |
| Change type / NOT NULL | schema + zod; fill empty rows first; review the table rebuild | 1–2 |
| Remove a table | 1st: route, resource, zod, React, relations pointing to it · 2nd: schema + FKs + junctions → `db:generate` | 2 |

Never edit an applied migration. Back up (D1 Time Travel / export) before anything that deletes data.

---

## 11. Build phases

| Phase | Work | Done when |
|---|---|---|
| 1 | `errors.ts`, `pagination.ts`, `table.ts` (+ index generation) | unit tests for index rules and cursors pass |
| 2 | `define.ts`, `access.ts`, `query.ts`, `repo.ts` (no relations) | access + validation + pagination tests pass |
| 3 | `routes.ts` + first test-only table end-to-end; typed client works in `apps/web` | e2e tests pass, `hono/client` types infer |
| 4 | `relations.ts` (belongsTo, hasOne, hasMany, manyToMany, nested children routes) | relations + cascade tests pass |
| 5 | hooks, middleware, serialize | hooks tests pass |
| 6 | `stats.ts`, `check-indexes.ts`, cost tests | cost tests within §6 targets |
| 7 | `docs/crud.md`, optional `.claude/skills/add-table` | guide reviewed |
| 8 | review, then merge to `main` (only then does the deploy migrate the real D1) | user approval |

---

## 12. Out of scope (for now)

- Syncing file rows with R2 objects (delete the file when the row goes; outbox trigger + cron).
- Full-text search, "page 7 of 120" (needs COUNT/OFFSET), soft delete, multi-tenant/organizations.

---

## 13. Open decisions

1. Example tables (`project`, `tag`, `note_settings`) only in tests, or real tables in the database?
2. Keep the security log unlinked on account deletion (current) or delete it with the account?
3. Default page size 20 and max 100 — OK?
4. Merge to `main` after phase 8, or earlier phases first?
