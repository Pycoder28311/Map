# Plan: reusable CRUD frontend

Status: **built** (all phases). How to use it: [docs/crud-frontend.md](crud-frontend.md).

Differences from this plan, found while building:
- **Styling:** the site has no styling (Tailwind is set up but not used), so the components are plain
  semantic HTML like every other page, not Tailwind.
- **`useCrudForm` → `meta(name)`:** in an edit form (update schema: every field optional) a text that
  can't be empty, such as a title, is still marked required, and emptying it is an error rather
  than "no changes".
- **Admin row types:** admin tables are mounted in a loop, so `AppType` can't carry them; the API
  exports `AdminRows` (apps/api/src/index.ts) for the registry.
- **`ADMIN_REAUTH_REQUIRED` during a form:** `RequireAdmin` replaces the page with its passkey
  prompt, so typed values are lost (rare: admin sessions last 12 hours). Changing that would mean
  changing `RequireAdmin`, which this plan leaves alone.
- **e2e:** written in TypeScript and run with Node's built-in type stripping (`npm run e2e`);
  `playwright` is a dev dependency of `apps/web`.
- Also fixed on the way: `test/crud/types.test.ts` sent a real request (the old "Network connection
  lost" error in `npm test`); now it is only type-checked.
Goal: one shared, typed, tested set of React functions and components that gives **any** CRUD table
(see [docs/crud.md](crud.md)) its full frontend (list, view, create, edit, delete, relations, admin
tables) with one line per table and no per-table data code.

Decisions taken (asked and answered):

| Question | Decision |
|---|---|
| Forms | **Own small hook** on the shared zod schemas. No new form library |
| Trying it out | **A real example ("demo") feature**: a few small tables in production that use every function. Easy to delete later (§9) |
| Instant updates | **Opt-in per call** (`{ optimistic: true }`). Default: wait for the server, then update |
| Tests | **Vitest + Testing Library** in `apps/web`, plus **one Playwright run** against `wrangler dev` |

---

## 0. Ground rules

- **The auth system is not touched.** No changes to:
  - sign-in, sign-up, passwords, passkeys, Google, email codes, sessions, account page;
  - `apps/api/src/auth/*` and `apps/api/src/middleware/auth.ts`;
  - `apps/web/src/lib/auth-client.ts`, `passkeys.ts`, `use-action.ts`;
  - `apps/web/src/routes/auth/*`, `RequireAuth.tsx`, `RequireAdmin.tsx`;
  - the existing admin users page and audit log (`routes/admin/index.tsx`), which stay on
    `authClient.admin.*`.
  The new code may **use** `RequireAuth` / `RequireAdmin` and read `useMe`, never change them.
- **The frontend protects nothing.** Every rule (signed in, owner, active admin, validation, rate
  limits, audit log) is already enforced by the server on every request. Browser checks exist only
  for quick feedback and fewer useless requests. Hiding a button is display only.
- **No real database while building.** Local D1 only (`wrangler dev`, tests). The demo migration
  reaches the real database only through the normal deploy when merged to `main`.
- **No new runtime dependencies.** Only dev dependencies for tests (Vitest, Testing Library, jsdom).
- Every phase ends with typecheck, lint, build and all tests passing.

---

## 1. What already exists (kept, moved, extended)

`apps/web/src/lib/crud-client.ts` has `request`, `ApiError`, `crudKeys`, `useCrudList`,
`useCrudItem`, `useCrudCreate`, `useCrudUpdate`, `useCrudRemove`. Nothing uses them yet. They move
into `apps/web/src/lib/crud/` and become the internals of `crudClient()`. Their caching behaviour
(saved row straight into the cache, lists refreshed) stays the same.

---

## 2. Files

```
apps/web/src/lib/crud/
  request.ts        request(), ApiError, isApiError()
  keys.ts           cache keys (crudKeys)
  client.ts         crudClient()  → useList, useItem, useChildren, useCreate, useUpdate, useRemove,
                                     prefetch, invalidate
  optimistic.ts     patch / remove a row inside cached list pages, with rollback
  errors.ts         crudErrorMessage(), fieldErrors(), useCrudErrorHandler()
  form.ts           useCrudForm(), changedFields()
  paged-source.ts   usePagedSource()  (for endpoints outside the CRUD system)
  index.ts          public exports
apps/web/src/lib/resources.ts       the registry: one crudClient() line per table
apps/web/src/components/crud/
  CrudList.tsx  CrudTable.tsx  LoadMore.tsx  CrudForm.tsx  RelationSelect.tsx
  MultiRelationSelect.tsx  ConfirmDelete.tsx  CrudError.tsx  index.ts
apps/web/src/routes/demo/           the demo pages (§8)
apps/web/src/routes/admin/demo-announcements.tsx
apps/web/test/                      Vitest tests (§10)
apps/web/e2e/crud.e2e.ts            the Playwright run (§10)
docs/crud-frontend.md               how to use it (written at the end)
```

`apps/web/src/lib/crud-client.ts` is deleted once everything has moved (it has no users).

---

## 3. Setup: one line per table

### `crudClient<Row, CreateInput, UpdateInput, Filters, Includes>(name, options?)`

| Argument | Type | Meaning |
|---|---|---|
| `name` | `string` | The table's resource name, e.g. `'demo-notes'` (`/^[a-z0-9-]+$/`, checked at startup) |
| `options.admin` | `boolean` (default `false`) | Use `/api/admin/<name>` (admin-only tables) |
| `options.invalidates` | `string[]` | Other tables whose cached lists and rows refresh after a change here (e.g. a note change refreshes `demo-projects`, whose `?include=notes` and `/:id/notes` show notes) |
| `options.staleTime` | `number` (default 30 000) | How long data counts as fresh (limits only how fast changes by **others** appear) |

**Types come from the API and the shared schemas, never written by hand:**
- `Row`: `InferResponseType` of the table's `GET /:id` in the typed client (`AppType`).
- `CreateInput` / `UpdateInput`: `z.input` of the zod schemas in `packages/shared`.
- `Filters`: the filter fields of the table's declared `lists` (a small type in the registry).
- `Includes`: the relations, e.g. `{ project: DemoProject | null; tags: DemoTag[] }`. `useItem`
  with `include: ['tags']` returns `Row & Pick<Includes, 'tags'>`.

```ts
// apps/web/src/lib/resources.ts
export const demoNotes = crudClient<DemoNote, CreateDemoNote, UpdateDemoNote, { projectId?: string | null }, DemoNoteIncludes>(
  'demo-notes',
  { invalidates: ['demo-projects'] },
)
export const demoAnnouncements = crudClient<…>('demo-announcements', { admin: true })
```

**Cache keys:** `['crud', base, name, …]` where `base` is `'api'` or `'admin'`, so the same name
under two bases never shares a cache. All keys start with `'crud'`, so `clearPrivateCache()`
already empties them when the user changes.

---

## 4. Data hooks (returned by `crudClient`)

| Function | Arguments | Returns / does |
|---|---|---|
| `useList(query?, opts?)` | `query: { sort?, limit?, ...Filters }` · `opts: { include?: (keyof Includes)[], staleTime?, enabled?, refetchInterval? }` | Infinite query: `rows` (all pages flattened), `fetchNextPage`, `hasNextPage`, states |
| `useItem(id, opts?)` | `id: string \| undefined` · `opts: { include?, staleTime?, enabled? }` | One row (+ included relations) |
| `useChildren(id, relation, query?, opts?)` | `id: string` · `relation`: a one-to-many relation name · `query: { sort?, limit? }` · `opts: { staleTime?, enabled? }` | `GET /:id/<relation>` as an infinite list |
| `useCreate(opts?)` | `opts: { onSuccess?(row), onError?(err) }` | `mutate(input)` / `mutateAsync(input)` |
| `useUpdate(opts?)` | `opts: { optimistic?: boolean, onSuccess?(row), onError?(err) }` | `mutate({ id, data })` |
| `useRemove(opts?)` | `opts: { optimistic?: boolean, onSuccess?(), onError?(err) }` | `mutate(id)` |
| `prefetch(id, opts?)` | `id` · `opts: { include? }` | Loads a row before its page opens (e.g. on hover) |
| `invalidate(id?)` | `id?` | Refreshes one row, or every cached list/row of the table |

**After a change** (same as today, plus `invalidates`):

| Change | Cache |
|---|---|
| create | the new row is cached; this table's lists and the `invalidates` tables refresh |
| update | the saved row replaces the cached one; rows cached with `?include=` refresh; lists refresh; `invalidates` refresh |
| remove | the row leaves the cache; lists refresh; `invalidates` refresh |

**`optimistic: true`** (opt-in): the row changes or disappears in the cached list pages at once.
If the server refuses, the saved snapshot is put back and the error is shown. After success the
lists still refresh, so the server's answer wins.

Paging is by cursor (`nextCursor`), as on the server: "Load more", never page numbers or totals.

---

## 5. Errors

| Function | Arguments | Does |
|---|---|---|
| `crudErrorMessage(err)` | `err: unknown` | A readable message for every server code (table below). Unknown → the server's `message`, never internals |
| `fieldErrors(err)` | `err: unknown` | `VALIDATION_ERROR` "`title: Too short`" → `{ title: 'Too short' }` |
| `useCrudErrorHandler()` | — | Returns `handle(err)`. **401** → `/auth/sign-in?next=<this page>` (through `safeNext`). **403 `ADMIN_REAUTH_REQUIRED`** → refreshes `['me']`, so the existing `RequireAdmin` shows its passkey prompt. Typed form values are kept (the form stays mounted) |

| Code | Message |
|---|---|
| `VALIDATION_ERROR` | under the field (or at the top if no field matches) |
| `UNAUTHORIZED` 401 | handled by `useCrudErrorHandler` |
| `FORBIDDEN` 403 | "You can't do this." |
| `ADMIN_REAUTH_REQUIRED` 403 | handled by `useCrudErrorHandler` |
| `NOT_FOUND` 404 | "This item doesn't exist any more." (also someone else's row) |
| `ALREADY_EXISTS` 409 | "This already exists." |
| `HAS_RELATED_ITEMS` 409 | "This has related items. Remove them first." |
| `INVALID_REFERENCE` 400 | "A linked item doesn't exist any more." |
| `PAYLOAD_TOO_LARGE` 413 | "This is too large." |
| 429 | "Too many requests. Try again in a moment." |
| network failure | "Network error. Check your connection and try again." |

---

## 6. Forms (own small hook)

### `useCrudForm(schema, opts)`

| Argument | Type | Meaning |
|---|---|---|
| `schema` | zod schema from `packages/shared` | The **same** schema the server validates with |
| `opts.defaults` | partial values | Start values (empty form for create) |
| `opts.original` | the loaded row as form values | Edit mode: only changed fields are sent |
| `opts.onSubmit` | `(values) => Promise<unknown>` | Usually `create.mutateAsync` / `update.mutateAsync` |

Returns `{ values, set(field, value), errors, formError, busy, dirty, submit, reset }`.

**What it checks before sending** (convenience only; the server checks again):
1. Runs the shared zod schema: required fields, lengths, ranges, formats, allowed values. Errors
   appear under each field after it is touched, and all of them on submit.
2. Cleans values: text trimmed by the schema, empty optional fields sent as `null` or left out,
   numbers converted from text.
3. Sends only fields in the schema (the schemas are `.strict()`; extra keys are dropped first).
   Never sends `id`, the owner or dates.
4. Edit: `changedFields(original, values)` sends only what changed (arrays such as `tagIds` are
   compared as sets). Nothing changed → no request, "No changes".
5. Many-to-many: no duplicates, at most `max` (from the schema).
6. One request per click: `busy` disables the submit button.
7. Text inputs get `maxLength` from the schema, so bodies stay far below the server's 100 KB limit.

**After the answer:** `VALIDATION_ERROR` goes on the field (`fieldErrors`). Other codes become
`formError` (`crudErrorMessage`). 401 / `ADMIN_REAUTH_REQUIRED` go to `useCrudErrorHandler`.
On success the form is reset (create) or its `original` becomes the saved row (edit).

### `changedFields(original, values)` → only the changed keys.

---

## 7. UI components

Styled with Tailwind like the rest of the site, accessible (labels, `aria-invalid`,
`aria-describedby` for errors, `aria-busy`, keyboard use, focus moves to the first error).
Row data is always rendered as text. Never `dangerouslySetInnerHTML`. Links built from data go
through a same-site check.

| Component | Props |
|---|---|
| `<CrudList>` | `list` (from `useList` / `useChildren` / `usePagedSource`) · `renderItem(row)` · `empty?` · `loadMoreLabel?` |
| `<CrudTable>` | `list` · `columns: { key, label, render?(row) }[]` · `rowActions?(row)` · `onRowClick?(row)` · `empty?` |
| `<LoadMore>` | `list`: "Load more" while `hasNextPage`; disabled while loading |
| `<CrudForm>` | `form` (from `useCrudForm`) · `fields: { name, label, type?, options?, render?, help? }[]` · `submitLabel?` · `onCancel?` |
| `<RelationSelect>` | `client` (e.g. `demoProjects`) · `value: string \| null` · `onChange(id)` · `labelKey` · `query?` · `allowNone?` · `noneLabel?` |
| `<MultiRelationSelect>` | `client` · `value: string[]` · `onChange(ids)` · `labelKey` · `max?` |
| `<ConfirmDelete>` | `remove` (from `useRemove`) · `id` · `label` · `onDone?()`. Asks first; explains `HAS_RELATED_ITEMS` |
| `<CrudError>` | `error: unknown`: the message from `crudErrorMessage`, `role="alert"` |

`<CrudForm>` field `type`s: `text` (default), `textarea`, `number`, `checkbox`, `select`
(`options`), `relation` / `relations` (renders the pickers above), or `render` for anything
custom. `required` and `maxLength` are read from the schema.

The pickers list only rows the server shows the user (their own, or public). The server checks
every link again (`linkable`).

### Adapter for endpoints outside the CRUD system

| Function | Arguments |
|---|---|
| `usePagedSource(key, fetchPage)` | `key: unknown[]` (must start with `'crud'` or another private prefix) · `fetchPage(cursor: string \| null) => Promise<{ items, nextCursor }>` |

Returns the same shape as `useList`, so `<CrudTable>`, `<CrudList>` and `<LoadMore>` work with it.
It is **not** applied to the existing admin users page or audit log in this plan (auth stays as
it is); it is tested on its own.

---

## 8. The demo feature (real tables)

Small but uses every function. Names start with `demo` so they don't clash with the test-only
example tables (`note`, `project`, `tag`, which the tests load into the same local database) and
are easy to find and delete.

**Tables** (`apps/api/src/db/schema.ts`, migration `0004_demo_crud.sql`):

| Table | Access | Fields | Relations | Lists |
|---|---|---|---|---|
| `demo_project` | `owner` | `name` (1–80) | hasMany `notes` | by `createdAt`, by `name` |
| `demo_note` | `owner` | `title` (1–120), `body` (≤ 2000), `done` (boolean), `projectId` (`set null`) | belongsTo `project`, manyToMany `tags` (≤ 10) | by `createdAt`, by `title`, `projectId` + `createdAt`, `done` + `createdAt` |
| `demo_tag` | `owner` | `name` (1–40), unique per user | — | by `name` |
| `demo_note_tag` | junction | | | |
| `demo_announcement` | `admin` | `title` (1–120), `body` (≤ 2000) | — | by `createdAt` |

- Zod schemas in `packages/shared/src/demo.ts` (used by the API and the forms).
- Resources in `apps/api/src/resources/demo.ts`. `demo-announcements` goes in
  `resources/admin.ts`, so it is served at `/api/admin/demo-announcements` with the admin checks,
  rate limit and audit log already in place.
- Routes in `apps/api/src/index.ts`. `check:indexes` covers all of them.

**Pages** (`apps/web/src/routes/demo/`, behind `RequireAuth`; the admin page behind `RequireAdmin`):

| Page | Uses |
|---|---|
| `/demo/notes` | `useList` with filters (project, done) and sort, `<CrudList>`, `<LoadMore>`, optimistic "done" toggle, `<ConfirmDelete>` |
| `/demo/notes/new`, `/demo/notes/:id/edit` | `useCrudForm`, `<CrudForm>`, `<RelationSelect>` (project), `<MultiRelationSelect>` (tags), `changedFields` |
| `/demo/notes/:id` | `useItem` with `include: ['project', 'tags']`, `prefetch` on hover in the list |
| `/demo/projects`, `/demo/projects/:id` | `useList`, `useChildren(id, 'notes')`, `invalidates` (moving a note refreshes the project) |
| `/demo/tags` | create and delete inline, `ALREADY_EXISTS` |
| `/admin/demo-announcements` | `admin: true`, `<CrudTable>`, create / edit / delete, `ADMIN_REAUTH_REQUIRED` → passkey prompt; every change appears in the audit log |

Links: "Demo" in the header for signed-in users. The admin page gets a link on `/admin` (a link
only; the existing admin page code is otherwise unchanged).

**Cost:** normal CRUD costs (docs/crud.md). Nothing runs unless a user opens the demo pages.

---

## 9. Deleting the demo later (2 commits, as in docs/crud.md)

1. Remove the pages, the registry lines, the routes, the resources and the shared schemas → deploy.
2. Remove the `demo_*` tables from `schema.ts` → `npm run db:generate` → deploy (drops them).

The reusable functions and components stay; only the example goes.

---

## 10. Tests

**Vitest + Testing Library + jsdom in `apps/web`** (`npm test -w apps/web`; the root `npm test`
runs both apps). `fetch` is replaced by a small fake server in the tests; no network.

| Area | Checks |
|---|---|
| `request` | JSON in/out, 204, `{ code, message }` → `ApiError`, network failure, `credentials: 'include'`, same-site relative URLs only |
| keys | admin and normal bases never share a cache; all keys start with `'crud'` |
| `crudClient` | each hook calls the right method and URL (`/api/x`, `/api/admin/x`, `/:id/<rel>`), encodes ids, sends `include`, filters and cursor; pages flatten; `hasNextPage` from `nextCursor` |
| cache | create / update / remove update the cache and refresh lists and `invalidates`; `?include=` rows refresh |
| optimistic | change shows at once; a refusal restores the snapshot exactly |
| errors | every code → message; `fieldErrors` parsing; 401 → sign-in with a safe `next`; `ADMIN_REAUTH_REQUIRED` refreshes `['me']` |
| `useCrudForm` | zod errors per field; trimming / empty → null; extra keys dropped; edit sends only changed fields (arrays as sets); no request when unchanged; one request per double-click |
| components | list / table render rows as text (an `<img onerror>` title stays text), Load more, empty state, pickers, max for multi-select, confirm before delete, `HAS_RELATED_ITEMS` message, focus on first error |
| `usePagedSource` | works with `<CrudTable>` and `<LoadMore>` |

**API tests** (existing Vitest in `apps/api`): the demo resources (owner isolation, links only to
own projects and tags, admin-only announcements refused for users and password-session admins,
audit rows written), plus `check:indexes`.

**One Playwright run** (`apps/web/e2e/crud.e2e.ts`, `npm run e2e`, against `wrangler dev` with
local D1; not part of the deploy): sign up → create a project, tags and a note with both → filter
and sort → load more → edit (only changed fields sent) → toggle done → delete with confirm →
another user can't see or open the note (404) → admin with a password session is asked for a
passkey on the announcements page → with a passkey (virtual authenticator) creates an announcement
→ it appears in the audit log.

---

## 11. Phases

| # | Work | Done when |
|---|---|---|
| 1 | Vitest + Testing Library set up in `apps/web`; move `crud-client.ts` into `lib/crud/` (`request`, `keys`) | tests run; behaviour unchanged |
| 2 | `crudClient` with all data hooks, `invalidates`, admin base, types; `optimistic.ts` | §10 client, cache, optimistic tests pass |
| 3 | `errors.ts`, `useCrudErrorHandler`, `form.ts` (`useCrudForm`, `changedFields`) | §10 error and form tests pass |
| 4 | Components (§7) and `usePagedSource` | §10 component tests pass |
| 5 | Demo tables: schema, shared zod, resources, routes, migration `0004_demo_crud.sql`, API tests | `npm test`, `check:indexes` pass |
| 6 | Demo pages and links, registry (`resources.ts`) | the pages work in `wrangler dev` |
| 7 | Playwright run; `docs/crud-frontend.md`; update `docs/crud.md` (frontend section) and READMEs | everything green; docs written |

Every phase: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`.

---

## 12. Adding a table's frontend later (the goal)

1. One line in `apps/web/src/lib/resources.ts`: `crudClient<…>('things', { … })`.
2. A page: `things.useList(...)` + `<CrudList>` / `<CrudTable>`, and
   `useCrudForm(createThingSchema, …)` + `<CrudForm fields=[…]>`.

No fetch code, no cache code, no error code per table.
