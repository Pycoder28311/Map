# The CRUD system — how to use it

Shared code in `apps/api/src/lib/crud/` gives any table the 5 standard functions — **list, get,
create, update, remove** — with security, pagination, relations and indexes built in. A table needs
one definition and one config; no query or route code.

Working examples (test-only, never deployed): `apps/api/test/fixtures/schema.ts` and
`resources.ts`. Tests: `apps/api/test/crud/`.

---

## Add a table in 5 steps

**1. The table** — `apps/api/src/db/schema.ts`

```ts
import { text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, ownerId, ref, table, updatedAt } from '../lib/crud/table' // ← this exact path

export const note = table(
  'note',
  {
    id: id(),                                               // UUID primary key
    userId: ownerId(),                                      // the owner; deleted with the account
    projectId: ref('project_id', () => project.id, 'set null'),
    title: text('title').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    owner: 'userId',
    lists: [                                                // ← these become the indexes
      { sort: 'createdAt' },                                // GET /api/notes
      { sort: 'title' },                                    // GET /api/notes?sort=title
      { filter: ['projectId'], sort: 'createdAt' },         // GET /api/notes?projectId=…
    ],
  },
)
```

**2. What clients may send** — `packages/shared/src/note.ts` (also used by the React forms)

```ts
export const createNoteSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    projectId: z.string().max(64).nullable().optional(),
  })
  .strict()                                                  // required: unknown fields → 400
export const updateNoteSchema = createNoteSchema.partial()
```

**3. The resource** — `apps/api/src/resources/notes.ts`

```ts
export const notes = defineResource({
  name: 'notes',
  table: note,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'], // required: ONLY the routes the pages use
  create: createNoteSchema,
  update: updateNoteSchema,
  columns: { id: note.id, title: note.title, projectId: note.projectId, createdAt: note.createdAt },
})
```

Add it to the list in `apps/api/src/resources/index.ts` (so `check:indexes` covers it).

**4. The routes** — `apps/api/src/index.ts`, in the `routes` chain, and the table in
`CrudTables` there (apps/web reads the row type and the operations from it):

```ts
  .route('/notes', crudRoutes(notes))
```

**5. Migration and checks** (all local — never `--remote`)

```bash
npm run db:generate -w apps/api      # writes the SQL (tables + generated indexes; CRUD tables WITHOUT ROWID)
npm run check:indexes -w apps/api    # every declared list uses an index
npm test                             # everything still passes
```

Commit to `main`; the deploy applies the migration to the real database.

---

## What you get

| Operation | Request | Does |
|---|---|---|
| `list` | `GET /api/notes?limit=20&cursor=…&sort=-createdAt&projectId=…&include=project` | A page: `{ items, nextCursor }` |
| `get` | `GET /api/notes/:id?include=project,tags` | One row, or 404 |
| `create` | `POST /api/notes` | Create → 201 |
| `update` | `PATCH /api/notes/:id` | Update (only changed fields are written) |
| `remove` | `DELETE /api/notes/:id` | Remove → 204 |

**Only the listed `operations` exist.** The others answer 404 like any unknown path, the typed
client doesn't have them, and `crudClient` gives no hook for them. List only what a page uses
(a template keeps the API small): e.g. tags that are never opened one by one have no `get`.
One parent's rows (a project's notes) are the filtered list: `GET /api/notes?projectId=…`.

The typed client in `apps/web` knows the listed ones: `api.api.notes.$post({ json: { title } })`.
For pages, use the reusable hooks and components instead: [crud-frontend.md](crud-frontend.md).

---

## Access

| `access` | Read | Write |
|---|---|---|
| `owner` | signed in, **own rows only** | own rows only |
| `shared` | lists: own rows; one row: also the people it is shared with, or anyone signed in when public | owner; editors change its content (Sharing below) |
| `public-read` | anyone | admins only |
| `public-owner` | anyone | signed in; own rows (admins any) |
| `admin` | admins | admins |

- Required, no default. Owner tables need `owner` in the table; **public tables add
  `listScope: 'all'`** (their lists show everyone's rows, so indexes must not start with the owner).
- The owner condition is inside the SQL of every get/update/delete: someone else's row → 404,
  exactly like a missing one. `userId` and `id` always come from the server.
- Admins have no special access to `owner` tables (private data).
- "Admin" here means an **active admin**: role `admin` read fresh from D1 and a passkey sign-in from
  the last 12 hours (`isActiveAdmin`, `packages/shared/src/admin.ts`). An admin signed in with a password or Google is treated
  exactly like a user. Admin-only tables go in `src/resources/admin.ts`: they are served at
  `/api/admin/<name>` behind `requireAdmin` (anyone else gets 404) and the admin rate limit.

---

## Lists, indexes and pagination

Each `lists` entry = one allowed query = one index `(owner, …filters, sort, id)`.
Plus: an index per foreign key (unless another index starts with it), and `unique` groups.
Redundant indexes are dropped automatically (fewer indexes = fewer writes).

**What the options can't say: `extra`.** CHECK constraints, and an index for a route of the site's
own that no list describes, written with Drizzle's builders next to the generated ones:

```ts
{ owner: 'userId', lists: […],
  extra: (t) => [
    check('follow_not_self', sql`${t.followerId} <> ${t.followeeId}`),
    // the invitations route: one pending invitation per item and person
    uniqueIndex('invitation_pending_once').on(t.objectId, t.recipientId).where(sql`${t.status} = 'pending'`),
  ] }
```

Every extra index costs a write per insert / delete: write next to it which query uses it.

**Fewer writes, built in:**

- **Every CRUD table is `WITHOUT ROWID`.** That covers every `table()` and `junction()`. Rows are
  stored in `id` order, so no separate primary-key index is kept: one write less on every insert
  and delete.
  - Drizzle can't declare this, so `npm run db:generate` (`scripts/generate-migration.mjs`) adds
    it to the migration it just made, and never touches applied ones.
  - `test/crud/without-rowid.test.ts` fails if a table misses it.
  - Always make migrations with `npm run db:generate`, not `drizzle-kit generate` directly.
  - If Drizzle ever rebuilds a table (some type changes), it is kept as well.
- **`ownerFromFilter: true` on a list whose ONE filter links to the same user's rows**, e.g.
  `{ filter: ['projectId'], sort: 'createdAt', ownerFromFilter: true }`.
  - The index becomes `(projectId, sort, id)` instead of `(owner, projectId, sort, id)`. It
    also serves the foreign key, so the separate `projectId` index goes: one write less.
  - Every row with that project belongs to one user, so lists stay just as fast.
  - The owner condition is still in every query; only the index changes.
  - When the Worker starts, it is refused unless the table is `owner` access with a
    `belongsTo(…, { linkable: 'owner' })` on that column. With `linkable: 'public'`, rows of many
    users could share the value.
  - Opt-in per list, not automatic: the index plan is fixed when the table is defined, before
    its relations are known.

- Only declared lists are allowed. `?sort=` / filters must match one entry, else 400.
- `?sort=title` ascending, `?sort=-title` or no sort: descending. Default = the first matching list.
- Filters are equality only; `?projectId=null` for "no project" (nullable columns).
- Pages: `?limit=` default 20, max 100. `nextCursor` is the "Next" button; `null` = last page.
  No `OFFSET`, no `COUNT`: page 500 costs the same as page 1.
- Sort columns must be NOT NULL. The owner column can't be a filter.

### Lighter list rows (`listColumns`)

```ts
columns: { id: note.id, title: note.title, body: note.body, createdAt: note.createdAt },
listColumns: ['id', 'title', 'createdAt'],   // lists leave out the (long) body
```

- Lists return only these of `columns`; so do children included as a list (`hasMany`,
  `manyToMany`). `get`, `create`, `update` and single included rows (`belongsTo`, `hasOne`)
  return every column. Must include `id`; checked when the Worker starts.
- The column isn't even read for a list (less work in D1 and in the Worker), and the pages that
  show lists get a fraction of the bytes.
- Typed as the full row: on a list page, treat the left-out fields as absent (or keep a separate
  type for list rows in apps/web).

### Fixed orders (`dir` + `then`)

A list the request can't re-sort, by several columns that may go different ways, e.g. pinned rows
first, then by a position the user arranges (a fractional-indexing key), then `id`:

```ts
lists: [{ sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] }]
```

- `dir` fixes the direction of `sort`; `then` adds columns after it, each with its own direction.
  `id` breaks the last ties, in the direction of the last key.
- The request can't change it: no `?sort`, or exactly `?sort=-pinned` (its own direction). The
  table's other lists keep `?sort=x` / `?sort=-x` as usual.
- The index stores the columns in exactly these directions when they are mixed
  (`… pinned DESC, position, id`, named `…_mixed_idx`), so every page is read from it without
  sorting. Pages continue with a cursor that holds every key's value (a cursor of another list is
  a 400). Every `then` column must be NOT NULL.
- Cost: the first page reads only its rows. A later page starts in its group (e.g. the unpinned
  rows) by an index seek — fine for the hundreds of rows a user arranges by hand.

### The Trash (`trash`)

A table whose rows go to a Trash first, and are deleted for good from there:

```ts
import { archived } from '../lib/crud/table'

export const note = table(
  'note',
  { id: id(), userId: ownerId(), title: text('title').notNull(), archived: archived(), createdAt: createdAt() },
  { owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt' }] },
)
```

- Every list shows the rows **not** in the Trash; `?archived=true` lists the Trash itself
  (`?archived=false` = the default). Included children (`hasMany`) leave out the ones in the Trash.
- Moving a row to the Trash and back is a normal update: put `archived: z.boolean()` in the
  **update** schema (not the create one: a new row is never in the Trash). `remove` deletes for good.
- The flag is an equality filter of every list, so it is in every list index, right after the
  owner: `(userId, archived, createdAt, id)`. Don't list it in `filter` yourself (refused).
- One row can still be opened (`get`) while it is in the Trash, by whoever may see it.
- The column must be a NOT NULL boolean (`archived()`); not combinable with `ownerFromFilter`.

### Save conflicts (`versioned`)

For rows several people (or devices) edit: nobody silently overwrites someone else's save.

```ts
// table: version: integer('version').notNull().default(0), editedBy: text('edited_by')
update: noteCreate.partial().extend({ baseVersion: z.number().int().min(0).optional() }),
versioned: { column: 'version', fields: ['title', 'body'], editedBy: 'editedBy' },
```

- An update that changes one of `fields` (the content) raises `version` by 1 and sets `editedBy`
  to the saver's id. Other fields (a pin, a position) keep the version. A save that changes
  nothing writes nothing.
- The write happens only if the version is still the one just read (in the UPDATE's WHERE): two
  saves at the same moment can't both win; the loser gets 409 `CONFLICT`.
- `baseVersion` (optional, in the update body): the version the client edited. If the row has a
  newer one → 409 `CONFLICT`, nothing written, even for non-content fields.
- A 409 says what was saved: `details: [{ path: 'version', message: '4' }, { path: 'editedBy',
  message: 'Ana' }]` (the saver's name, `''` without `editedBy`), so a page can say who saved.
- `version` / `editedBy` are never written by clients (refused at startup if a schema has them).
  `editedBy` is another user's id on a shared row: return it only through `serialize`, e.g.
  `editedByMe: editedBy === ctx.user?.id`.
- Not combinable with many-to-many inputs (a lost race must write nothing).

### Sharing (`access: 'shared'`)

Rows that their owner can share with other people, as **reader** or **editor**, or make public:

```ts
// schema.ts: ONE rights table for every shared resource
export const objectRight = rights('object_right')
export const page = table('page', {
  id: id(), userId: ownerId(), title: text('title').notNull(),
  pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
  visibility: text('visibility', { enum: ['private', 'public'] }).notNull().default('private'),
  archived: archived(), version: integer('version').notNull().default(0), editedBy: text('edited_by'),
  createdAt: createdAt(),
}, { owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt' }] })

// the resource
access: 'shared',
shared: { rights: objectRight, visibility: 'visibility', ownerFields: ['pinned', 'visibility', 'archived'], editorFields: [] },
versioned: { column: 'version', fields: ['title'], editedBy: 'editedBy' },   // recommended with editors
```

| Who | `get` | `update` | `list` / `create` / `remove` |
|---|---|---|---|
| the owner | yes | everything | yes (their rows) |
| an editor (a right) | yes, without `ownerFields` | the content; an owner field → **403** | no (404 for remove) |
| a reader (a right) | yes, without `ownerFields` and `editorFields` | **403** | no |
| anyone signed in, row `visibility = 'public'` | as a reader | **403** | no |
| anyone else | **404** (like a missing row) | 404 | no |

- Every answer says what the caller may do: `access: 'owner' | 'editor' | 'reader'` (lists and
  creates: `'owner'`).
- **One query** decides `get`: the row by primary key, joined to the caller's right through the
  rights table's unique index. An editor's write is checked again **inside the UPDATE**
  (`owner = me OR EXISTS(editor right)`), so a right removed a moment before is respected.
- A row in the Trash is its owner's only. `visibility` and the Trash column must be `ownerFields`
  (only the owner decides who sees the row) — checked at startup.
- Deleting a row deletes its rights in the same batch. Deleting an account deletes its rights
  (cascade) and its rows; rights others gave on those rows then point at nothing and match nothing.
- Giving and taking rights is the site's own route (who may invite whom is a product rule):
  insert / delete rows of the rights table (`resource` = the resource's name, `rowId`, `userId`,
  `role`, `grantedBy`). Routes of a site's own (a file of a shared row) check access with
  `accessOf(resource, ctx, id)` → `'owner' | 'editor' | 'reader' | null`, and `canEdit(access)`.
- Includes into a shared resource show the caller's own rows only; shared tables can't be cached.

---

## Relations

```ts
relations: {
  project:  belongsTo((): AnyResource => projects, { column: note.projectId, linkable: 'owner' }),
  settings: hasOne((): AnyResource => settings, { column: noteSettings.noteId }),
  tags:     manyToMany((): AnyResource => tags, {
              through: noteTag, from: noteTag.noteId, to: noteTag.tagId,
              input: 'tagIds', max: 20, linkable: 'owner' }),
},
includable: ['project', 'settings', 'tags'],
// on projects:
relations: { notes: hasMany((): AnyResource => notes, { column: note.projectId, limit: 20 }) },
```

The `(): AnyResource =>` annotation is required (resources point at each other).

| Kind | Needs | No connection |
|---|---|---|
| `belongsTo` | a `ref()` column in this table | `null` |
| `hasOne` | a `ref()` in the other table + `unique: [['noteId']]` | `null` |
| `hasMany` | a `ref()` in the other table + a list `{ filter: ['projectId'], … }` there | `[]` |
| `manyToMany` | a `junction('note_tag', [...], [...])` table | `[]` |

- **Writing links:** `projectId` / `tagIds` are checked against `linkable` (`owner` = own rows,
  `public` = any visible row, `admin`). Missing and not-yours give the same 400.
- **Updating:** field missing = unchanged · `null` = unlink · `[]` = remove all · value = replace
  (many-to-many is diffed: only added/removed links are written). Row + links = one atomic batch.
- **Including:** `?include=a,b`, allow-listed, 1 level, each relation uses its own access rule and
  `columns`. All relations in one round trip; many-to-many in one query for the whole page.
- **Deleting:** `ref(…, 'cascade')` deletes children, `'set null'` clears the link,
  `'restrict'` refuses (409 `HAS_RELATED_ITEMS`). Deleting an account deletes every row with
  `ownerId()` (cascade).

---

## Custom logic per table / operation

```ts
middleware: { all: [...], create: [rateLimitThis] },         // Hono middleware
hooks: {
  beforeCreate: async (ctx, input) => ({ ...input, title: input.title.trim() }),
  beforeUpdate: async (ctx, row, input) => { if (row.locked) throw forbidden('Locked'); return input },
  beforeRemove: async (ctx, row) => {},
  afterCreate / afterUpdate(ctx, row, before) / afterRemove: async (ctx, row) => ctx.waitUntil(cleanup(row)),
  // (the remove hooks get the whole stored row, also the columns the resource never returns)
},
serialize: (row, ctx) => ({ ...row, url: `/notes/${row.id}` }),  // shapes EVERY output
```

Order: global middleware → table middleware → access → validation → before hook →
**id/owner re-applied** → query with owner condition → after hook → serialize.
Hooks get validated input and owner-checked rows; they can refuse or adjust, never skip checks.
Throw `forbidden()` / `badRequest()` from `src/lib/errors`.

**Columns only the server writes** (`serverFields`): a value a hook computes, e.g. a preview made
from the text. They are never in the create/update schemas (a client sending one: 400); a hook
returns them with the input:

```ts
serverFields: ['preview'],
hooks: {
  beforeCreate: (ctx, input) => ({ ...input, preview: previewOf(input.body ?? '') }) as typeof input,
  beforeUpdate: (ctx, row, input) => (input.body === undefined ? input : ({ ...input, preview: previewOf(input.body) }) as typeof input),
},
```

Anything else a hook adds (not a schema field, not a server field) is dropped.

**Rows deleted with a row** (`removeWith`): rows of other tables that point at it without a foreign
key (one column can't point at several tables), e.g. the invitations to a shared row. They are
deleted in the same batch as the row, before it; `owned` keeps them when the remove is refused:

```ts
removeWith: (ctx, id, owned) => [ctx.db.delete(invitation).where(and(eq(invitation.objectId, id), owned))],
```

---

## Caching

One cache for each kind of data (the times are in `packages/shared/src/site.ts` → `cache`):

| Data | Cache | Kept | How |
|---|---|---|---|
| Sign-in data (session, account page) | **React** (this tab's memory) | fresh 5 min | automatic; emptied when the user changes |
| Private tables (`owner`, `admin`) | **React** | fresh 5 min | the default: `'react'` |
| Public tables that change rarely | **Cloudflare (Cache API)** + React | 1 hour at Cloudflare, purged on every change | `'edge'` |
| Data that must always be current | **React**, asked again on every page | 0 | `'live'` |
| Site files (JS, CSS, images) | **CDN + browser** | 1 year (names change every build) | automatic (`apps/web/public/_headers`) |
| Uploaded files | **CDN + browser** | 1 year (a new upload gets a new key) | `FILES_PUBLIC_URL` (apps/api/README.md, Uploads) |

Inside the 5 fresh minutes a page shows React's copy with **no request**. Your own changes show at
once (each change refreshes what it touched); the 5 minutes only delay changes made elsewhere
(other users, your other devices) until a reload. Every CRUD answer without `cache` is sent with
`Cache-Control: no-store`: browsers and Cloudflare never keep private or database data.

### Choosing per table — one line in `packages/shared/src/caching.ts`

```ts
export const tableCache: Record<string, TableCache> = {
  articles: 'edge',     // public, changes rarely: Cloudflare 1 hour + React 5 min
  orders: 'react',      // private (the default: listing it is optional)
  stock: 'live',        // always current
  news: { mode: 'edge', edgeSeconds: 600, browserSeconds: 30, staleSeconds: 60 }, // fine-tuned
}
```

The API (Cloudflare's cache) and the website (React's cache) both read this file, so switching a
table is one edit and a deploy. `'edge'` on a table that isn't `public-read` / `public-owner` stops
the API at startup, and a test fails for a name that isn't a table. (`cache` in `defineResource`
still overrides the file for one table.)

- **Cached addresses** (stable, so a change knows exactly what to purge): `GET /api/articles/:id`
  with no parameters, and the **first page** of each list without filters (`/api/articles`,
  `?sort=title`, `?sort=-title`). Filters, next pages, `?limit=`, `?include=` always read D1.
- **One copy for every visitor**, computed as an anonymous visitor (the session isn't even read),
  so nothing user-specific can leak and a HIT costs **0 D1 reads**. Headers: `X-Cache: HIT|MISS`.
- **After create / update / remove**: only that row's address + the first list pages are deleted —
  here at once, and in every data center through the Purge API when `CF_ZONE_ID` +
  `CF_PURGE_TOKEN` are set (`maxAge` is the safety net if a purge fails). The author sees the change
  at once (their React cache gets the saved row).
- **Not for** data that changes all the time (comments, chat): just read D1 (indexed) and, if
  needed, refresh in React every 10–30 s (`refetchInterval`).
- Works only on a **custom domain**: on `*.workers.dev` every request is a MISS (reads D1).

Purge settings (Worker → Settings → Variables and Secrets, both or neither):
`CF_ZONE_ID` (Text: the domain → Overview → Zone ID) and `CF_PURGE_TOKEN` (Secret: My Profile →
API Tokens → custom token with only *Zone → Cache Purge → Purge* for that domain).

### React cache for private data

```ts
// apps/web/src/lib/resources.ts: one line per table (types from the API and the shared schemas)
export const notes = crudClient<Note, CreateNote, UpdateNote, { projectId?: string | null }, { tags: Tag[] }>('notes')

const list = notes.useList({ sort: '-createdAt' })                 // list.rows · list.fetchNextPage()
const note = notes.useItem(id, { include: ['tags'] })
const update = notes.useUpdate()                                   // update.mutate({ id, data })
```

Forms, lists, tables and relation pickers for any table: [crud-frontend.md](crud-frontend.md).

- Your own changes show **immediately** (the saved row goes into the cache, lists refresh),
  whatever `staleTime` is. `staleTime` (default 30 s, per hook) only limits how long changes by
  **others** take to appear: use `{ staleTime: 0 }` for data that must always be current.
- When the signed-in user changes (sign-out, deletion, another account) the cache is emptied
  (`components/ClearCacheOnUserChange.tsx`), so nobody sees the previous user's data.

## Cost (measured with D1's counters, `test/crud/cost.test.ts`)

Every kind of request, including the session check:
[request-costs.md](request-costs.md).

Note table with 5 secondary indexes:

| Function | Rows read | Rows written |
|---|---|---|
| list (20) | 21 | 0 |
| list (20) + 3 includes, nothing linked | 21 | 0 |
| get | 1 | 0 |
| create | 1 | 6 (row + 5 indexes; no separate primary-key index: WITHOUT ROWID) |
| update, nothing changed | 1 | **0** |
| update of an unindexed field | 3 | 1 |
| remove | 3 | 1 (+ cascaded children) |
| get / first page of a cached table, HIT | **0** | 0 |

See it while developing: `CRUD_STATS=on` in `apps/api/.dev.vars` logs
`[crud] GET /api/notes → 1 queries, rows read 21, rows written 0` for every request.
Keep 2–4 lists per table: every index costs a write on each insert.

---

## Changing tables later

| Change | How | Commits |
|---|---|---|
| Add a field | column (nullable or default) → zod → `columns` → `lists` if sorted/filtered → `db:generate` | 1 |
| Remove a field | 1st: zod, `columns`, `lists`, hooks, React · 2nd: the column → `db:generate` | 2 |
| Rename (code only) | `newName: text('old_name')` | 1, no migration |
| Rename (database) | change the name; answer "rename" in drizzle-kit | 2 |
| Type / NOT NULL | fill empty rows first; review the generated table rebuild | 1–2 |
| Remove a table | 1st: route, resource, zod, React, relations to it · 2nd: table + refs + junctions → `db:generate` | 2 |

Two commits for removals because the deploy migrates first, then switches code.
Never edit an applied migration. Back up (D1 Time Travel) before deleting data.

---

## Startup checks (fail at once instead of exposing data)

`defineResource` refuses: unknown access · missing or empty `operations`, an unknown or repeated
one · `middleware` or `hooks` for an operation not listed · non-strict schemas · `id` / owner in a schema ·
`columns` from another table · no `id` in `columns` · public access on an owner-scoped table (or
the reverse) · `includable` names that aren't relations. On first use: `linkable: 'public'` to a
private table, `hasMany` without a matching list, `hasOne` without a unique column.

## Tests

```bash
npm test -w apps/api              # auth + CRUD (local Workers runtime, throw-away D1)
npm run check:indexes -w apps/api # EXPLAIN QUERY PLAN for every declared list
npm run db:generate:test -w apps/api  # after changing test/fixtures/schema.ts
```
