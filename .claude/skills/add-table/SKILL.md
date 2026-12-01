---
name: add-table
description: Add, change or remove a database table and its API in BackendFormat using the reusable CRUD system (apps/api/src/lib/crud). Use when the user asks for a new table, model, resource or endpoint for data, or to add/remove/rename a field or a relation (one-to-many, one-to-one, many-to-many).
---

# Add or change a table (BackendFormat CRUD system)

Read `docs/crud.md` first; it is the source of truth. Follow it exactly.

## Rules
- Never run anything with `--remote`, and never `db:migrate:remote`. Only local commands. The real
  database changes only when the user's push to `main` deploys.
- Don't change the auth part (`src/auth/*`, Better Auth tables) unless the user asks for it.
- Schema files import helpers from `../lib/crud/table` (not the `lib/crud` barrel: drizzle-kit runs in Node).
- Every create/update schema is a zod `.strict()` object; never include `id` or the owner column.
- Lists: 2–4 per table, only what the frontend uses. Each list is an index (a write per insert).
- Public tables (`public-read`, `public-owner`) need `listScope: 'all'` on the table.
- Relation targets are written `(): AnyResource => other`.
- `operations` is required: list ONLY the routes the pages use (`list`, `get`, `create`, `update`,
  `remove`). The others don't exist (404). One parent's rows = the filtered list, not a route.
- Options for tables people arrange and share (docs/crud.md, each with its section): a Trash
  (`trash: 'archived'` + `archived()`), a fixed order like pinned-then-position (`{ sort, dir, then }`),
  lighter list rows (`listColumns`), save conflicts (`versioned`, recommended with editors), and
  sharing (`access: 'shared'` + one `rights()` table: readers, editors, public rows). Use them
  instead of hand-written routes.
- Caching per table in `packages/shared/src/caching.ts` ('edge' only for public tables read a lot
  and changed rarely — never for private data or things that change all the time). docs/crud.md, Caching.

## Adding a table
1. Table with `table()` + `lists` in `apps/api/src/db/schema.ts` (import `table`, `id`, `ownerId`, … from
   `../lib/crud/table`). The test-only tables in `apps/api/test/fixtures/` show every kind:
   owner, public, admin, belongs-to, one-to-one, many-to-many.
2. zod schemas in `packages/shared/src/<name>.ts` (export from `packages/shared/src/index.ts`).
3. `defineResource({...})` in `apps/api/src/resources/<name>.ts`; add it to `src/resources/index.ts`.
4. `.route('/<name>', crudRoutes(<resource>))` in the `routes` chain of `apps/api/src/index.ts`
   (import `crudRoutes` from `./lib/crud`; admin tables: `src/resources/admin.ts` instead), and the
   table in `CrudTables` there (it starts as `Record<never, never>`: make it an object type).
5. Caching: ask the user (unless obvious) and add the table to `packages/shared/src/caching.ts`:
   `'edge'` for public tables read a lot and changed rarely, `'live'` for data that must always be
   current, nothing (= `'react'`) for private tables and the rest.
6. Frontend: one `crudClient<CrudRows['<name>'], Create, Update, CrudOperations['<name>'], …>` line
   in `apps/web/src/lib/resources.ts` (docs/crud-frontend.md).
7. `npm run db:generate -w apps/api` — review the SQL (no table rebuilds of referenced tables without telling the user).
8. `npm run typecheck`, `npm run check:indexes -w apps/api`, `npm test`, `npm run build`.
9. Tell the user what the migration does before they push it to `main`.

## Removing a field / table or renaming in the database
Two commits: first stop using it everywhere (zod, `columns`, `lists`, hooks, React, relations),
then remove it from the schema and generate the migration. Warn the user that data is deleted
and suggest D1 Time Travel / an export first.
