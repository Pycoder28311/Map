# The CRUD frontend — how to use it

Reusable React code that gives any CRUD table (see [crud.md](crud.md)) its whole frontend: list,
view, create, edit, delete, relations and admin tables. One line per table and no fetch, cache or
error code per table.

- Data and logic: `apps/web/src/lib/crud/`
- Components: `apps/web/src/components/crud/`
- Registry (one line per table): `apps/web/src/lib/resources.ts`
- Working example: the demo feature, at `/demo` and `/admin/demo-announcements`
  (`apps/web/src/routes/demo/`)

**Nothing here protects anything.** The server checks every request: signed in, owner, active
admin, validation, rate limits and the audit log. Browser checks only give quick feedback. The
auth system (sign-in, passkeys, account, `RequireAuth` / `RequireAdmin`) is separate and is not
used through this code.

---

## Add a table's frontend in 2 steps

**1. One line in `src/lib/resources.ts`**

```ts
export type Thing = CrudRows['things']                    // the row type, from the API's own types
export const things = crudClient<
  Thing,
  CreateThing,
  UpdateThing,
  CrudOperations['things'],                                // only these hooks exist (the API's `operations`)
  { categoryId?: string | null },                          // filters
  { category: Category | null }                            // includes
>('things', { invalidates: ['categories'] })               // other tables to refresh after a change
// admin-only table (served at /api/admin/<name>): crudClient<…>('things', { admin: true })
// CrudRows / CrudOperations: add the table to CrudTables in apps/api/src/index.ts
```

**2. A page**

```tsx
const list = things.useList({ sort: '-createdAt' }, { include: ['category'] })
<CrudList list={list} renderItem={(t) => t.name} />          // or <CrudTable columns=[…]>

const create = things.useCreate()
const form = useCrudForm(createThingSchema, { defaults: { name: '' }, onSubmit: (v) => create.mutateAsync(v) })
<CrudForm form={form} fields={[{ name: 'name', label: 'Name' }]} />
```

---

## Setup

### `crudClient<Row, Create, Update, Ops, Filters, Includes>(name, options?)`

| Argument | Meaning |
|---|---|
| `name` | The resource name, e.g. `'demo-notes'` (`a-z 0-9 -`, checked at startup) |
| `options.admin` | `true` → `/api/admin/<name>` |
| `options.invalidates` | Other tables whose cached lists and rows refresh after a change here |
| `options.staleTime` | How long data counts as fresh (default 30 s). Only limits how fast changes by **others** appear |

| Type | From |
|---|---|
| `Row` | `CrudRows['name']`: a row as the API sends it (`apps/api/src/index.ts`) |
| `Create` / `Update` | `z.input` of the shared schemas in `packages/shared` |
| `Ops` | `CrudOperations['name']`: the table's `operations`. Only their hooks exist (below) |
| `Filters` | The filter fields of the table's `lists`, e.g. `{ projectId?: string \| null; done?: boolean }` |
| `Includes` | The relations `?include=` can add, e.g. `{ project: Project \| null; tags: Tag[] }` |

A wrong filter, include or field name is a TypeScript error, and so is a hook for an operation
the table doesn't have (e.g. `useItem` on a table without `get`).

## Data hooks

| Function (operation) | Arguments | Gives |
|---|---|---|
| `useList(query?, opts?)` (`list`) | `query: { sort?, limit?, ...Filters }` · `opts: { include?, staleTime?, enabled?, refetchInterval? }` | `rows` (all loaded pages), `fetchNextPage`, `hasNextPage`, states |
| `useItem(id, opts?)` (`get`) | `id` · `opts: { include?, staleTime?, enabled? }` | `data`: one row (+ included relations) |
| `useCreate(opts?)` (`create`) | `opts: { onSuccess?, onError? }` | `mutate(input)` / `mutateAsync(input)` |
| `useUpdate(opts?)` (`update`) | `opts: { optimistic?, onSuccess?, onError? }` | `mutate({ id, data })` |
| `useRemove(opts?)` (`remove`) | `opts: { optimistic?, onSuccess?, onError? }` | `mutate(id)` |
| `prefetch(id, opts?)` (`get`) | `id` · `opts: { include? }` | Loads a row before its page opens (on hover) |
| `invalidate(id?)` (always) | `id?` | Refreshes one row, or everything of the table |

**After a change:**
- **create:** the new row is cached; this table's lists and the `invalidates` tables refresh.
- **update:** the saved row replaces the cached one; copies with `?include=` refresh; lists and
  `invalidates` refresh.
- **remove:** the row leaves the cache; lists and `invalidates` refresh.

**`optimistic: true`** (opt-in) changes or removes the row on screen before the answer. A refusal
puts back the exact copy from before. Use it for small, likely-to-succeed actions (a checkbox, a
delete in a list).

Filters and sort must match one of the table's declared `lists` (one filter at a time if each
list has one). Paging is "Load more", never page numbers or totals. `null` filters mean "empty"
(`{ projectId: null }` → notes without a project).

## Errors

| Function | Does |
|---|---|
| `crudErrorMessage(err)` | A readable message per code: `NOT_FOUND`, `ALREADY_EXISTS`, `HAS_RELATED_ITEMS`, `INVALID_REFERENCE`, `PAYLOAD_TOO_LARGE`, 429, network errors. The server's message for validation. Never internals: 5xx and unknown errors give "Something went wrong" |
| `fieldErrors(err)` | `VALIDATION_ERROR` "`title: Too short`" → `{ title: 'Too short' }` |
| `useCrudErrorHandler()` | Returns `handle(err)`. **401** → sign-in, then back to this page. **`ADMIN_REAUTH_REQUIRED`** → marks this session as not active and reloads the session (`lib/admin-status.ts`), so `RequireAdmin` shows its passkey sign-in. Returns `false` for anything else |

`useCrudForm` and `<ConfirmDelete>` already use all three. In custom code:
`onError: (e) => handle(e) || setError(e)` and `<CrudError error={error} />`.

When a whole page can't load its row (wrong address, someone else's row, no permission), show the
generic error page instead: `if (!item.data) return <ApiErrorPage error={item.error} />` gives
"Page not found" for 404, "No access" for 403, "Please sign in" for 401 (see apps/web/README.md).

## Forms

### `useCrudForm(schema, opts)`

| Argument | Meaning |
|---|---|
| `schema` | The shared zod schema: **create** schema for new rows, **update** schema for edits |
| `opts.defaults` | Start values of a new form |
| `opts.original` | Edit: the loaded row as form values (e.g. `tagIds: note.tags.map(t => t.id)`) |
| `opts.onSubmit(values)` | Sends them, e.g. `create.mutateAsync` or `(data) => update.mutateAsync({ id, data })` |
| `opts.onSuccess` / `opts.onError` / `opts.successMessage` | After the answer |
| `opts.draftKey` | Keep unsent values in this tab (below), e.g. `'note-new'`, `` `note-edit:${id}` `` |
| `opts.warnOnLeave` | Ask before leaving with unsaved changes (below) |

Returns `{ values, set, touch, errors, formError, info, busy, dirty, submit, reset, fieldId, meta,
restored, discardDraft, cancel, leave }`.

**Before sending:**
- Runs the same schema the server uses. Errors show under a field once it was left, and all of
  them after a submit. The first one gets the focus.
- Cleans the values:
  - text is trimmed by the schema;
  - fields the schema doesn't know (`id`, `userId`, anything else) are dropped;
  - lists lose duplicates;
  - an empty text the field doesn't accept becomes `null` or is left out.
- Edit sends **only the changed fields**. Lists are compared as sets, so order doesn't count.
  Nothing changed → "No changes." and no request. A required text the user emptied is an error,
  not "no change".
- One request per click (`busy`, also against double clicks).

**After the answer:** a `VALIDATION_ERROR` goes under its field. Other errors go to `formError`.
401 and `ADMIN_REAUTH_REQUIRED` go to `useCrudErrorHandler`. A new form is emptied; an edit form
keeps the saved values as its new starting point.

### Drafts (`draftKey`): typed values survive signing in again

While a form has unsaved changes, its values are kept in this tab's `sessionStorage`
(`lib/crud/draft.ts`):
- **Saved** at most every 500 ms, and once more when the page closes.
- **Restored** when the same form opens again, with "Your unsaved changes were restored." and a
  **Discard** button.
- **When it matters:**
  - **Session ended (401) while saving:** the draft is marked "kept", the user goes to sign-in,
    and comes back to the form with the text.
  - **Admin power needs a passkey again:** `RequireAdmin` shows its prompt, then the form comes
    back with the text.

| Rule | |
|---|---|
| Whose | saved under the user's id; another user never gets it |
| Edit forms | restored only if the row still has the same values (else dropped: old text never overwrites a newer change) |
| Removed | after a save, on Cancel / Discard / "Leave", after 24 hours, over 50 KB not saved; tab closed → gone |
| Sign-out | every draft goes except "kept" ones (a session that ended looks exactly like a sign-out); another user signing in removes all of them |
| Secrets | a schema with a password / secret / token / key field can't use `draftKey` (error at startup) |
| Storage blocked | the form works without drafts |

### Leave warning (`warnOnLeave`)

- **Links inside the site:** "You have unsaved changes. Leave this page?" (Leave / Stay), using
  React Router's `useBlocker`. It needs the data router of `main.tsx`.
- **Reload or closing the tab:** the browser's own prompt.
- **Never asked** after a save, on Cancel, or when a refused save (401) sends the user to
  sign-in; the draft keeps the text there.

## Links from data

- **`safeUrlSchema`** (`packages/shared`): the one rule for addresses people type in. Only
  `https://` / `http://` with a real host, no user name or password, at most 2000 characters. The
  API refuses anything else (400), and forms show the same error under the field.
- **`<SafeLink href={row.url} />`** checks it again when showing:
  - links on this site become router links;
  - other sites open in a new tab with `rel="noopener noreferrer nofollow"`;
  - anything else (`javascript:`, `data:`, `//host`…) is shown as plain text.

  `safeHref(value)` is the same check as a function. `<CrudTable>` never makes links by itself:
  use `render: (row) => <SafeLink href={row.url} />`.

## Components

| Component | Props |
|---|---|
| `<CrudList>` | `list` · `renderItem(row)` · `empty?` · `loadMoreLabel?` |
| `<CrudTable>` | `list` · `columns: { key, label, render? }[]` · `rowActions?(row)` · `onRowClick?(row)` · `empty?` · `caption?` |
| `<LoadMore>` | `list` · `label?` |
| `<CrudForm>` | `form` · `fields: FieldSpec[]` · `submitLabel?` · `onCancel?` |
| `<RelationSelect>` | `client` · `value` · `onChange(id \| null)` · `labelKey` · `query?` · `allowNone?` · `noneLabel?` |
| `<MultiRelationSelect>` | `client` · `value: string[]` · `onChange(ids)` · `labelKey` · `max?` · `query?` |
| `<ConfirmDelete>` | `remove` · `id` · `label` · `onDone?` · `buttonLabel?` |
| `<CrudError>` | `error` |
| `<LeaveWarning>` | `form` (already inside `<CrudForm>`) |
| `<SafeLink>` | `href` · `children?` |

`FieldSpec`: `{ name, label, type?, options?, source?, labelKey?, query?, help?, placeholder?, render? }`.

| `type` | Shows |
|---|---|
| `text` (default) | a text input |
| `textarea` | a multi-line text box |
| `number` | a number input |
| `checkbox` | a checkbox |
| `select` | a dropdown of `options` |
| `relation` | a `<RelationSelect>` from `source` |
| `relations` | a `<MultiRelationSelect>` from `source` |

`render` covers anything else (dates, rich text…). Required marks (`*`), `maxLength` and the most
tags allowed come from the schema.

The `list` the components take is any `ListResult`: from `useList` or
**`usePagedSource(key, fetchPage)`**, which turns any other cursor-paginated endpoint into the same
shape.

Plain HTML like the rest of the site (no CSS framework). Row data is always shown as text;
`<CrudTable>` formats values with `formatCell` (dates, yes/no, lists, `—` for empty). Never use
`dangerouslySetInnerHTML` with row data.

---

## Cache and privacy

- Everything lives in TanStack Query, in this tab's memory only. Keys are
  `['crud', 'api' | 'admin', name, …]`.
- When the signed-in user changes, `ClearCacheOnUserChange` empties the cache.
- The API answers CRUD requests with `Cache-Control: no-store`, so browsers keep no copy.

## Tests

```bash
npm test -w apps/web       # Vitest + Testing Library (jsdom), with a fake API: no network
npm run e2e -w apps/web    # one Playwright run through the demo pages (see apps/web/e2e/crud.e2e.ts)
```

The e2e run needs the built site served by `npm run dev:api` with the **local** database
(`npm run build && npm run db:migrate:local`), and `apps/api/.dev.vars` with
`BETTER_AUTH_URL=http://localhost:8787` and `PASSWORD_BREACH_CHECK=off`. The first time on a new
computer, run `npx playwright install chromium`.

## The demo feature

Tables `demo_project`, `demo_note`, `demo_tag`, `demo_note_tag` and `demo_announcement`
(migrations `0004_demo_crud.sql`, `0005_demo_note_url.sql`). Each user's projects, notes and tags are private; announcements
are admin-only.

| Page | Shows |
|---|---|
| `/demo/notes` | filters and sort in the address, Load more, a done checkbox that changes at once (optimistic), delete with confirm, preloading a note on hover |
| `/demo/notes/new`, `/demo/notes/:id/edit` | forms with a project picker, tag checkboxes and a link (`safeUrlSchema`); edit sends only the changes; drafts and the leave warning |
| `/demo/notes/:id` | `include: ['project', 'tags']` |
| `/demo/projects`, `/demo/projects/:id` | rename, the project's notes (`demoNotes.useList({ projectId })`), a quick note that refreshes them (`invalidates`) |
| `/demo/tags` | add, rename inline, a duplicate name → "This already exists." |
| `/admin/demo-announcements` | `<CrudTable>` on an admin table: passkey admins only, every change in the audit log |

**To delete the demo later** (2 commits, as in [crud.md](crud.md#changing-tables-later)):
1. Remove:
   - the pages (`routes/demo/`, `routes/admin/demo-announcements.tsx`), their routes in `main.tsx`
     and the links in `App.tsx` and `routes/admin/index.tsx`;
   - the `demo*` lines in `lib/resources.ts`;
   - the routes in `apps/api/src/index.ts` (and `CrudTables`);
   - `resources/demo.ts` and its entries in `resources/index.ts` and `resources/admin.ts`;
   - `packages/shared/src/demo.ts`;
   - `test/demo.test.ts`, `test/request-costs.test.ts` (or point it at your own tables), and
     `e2e/crud.e2e.ts`.

   Then deploy.
2. Remove the `demo*` tables from `apps/api/src/db/schema.ts`, run `npm run db:generate`, and
   deploy. This drops the tables.

The reusable functions and components stay.
