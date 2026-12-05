# Adding a table (Map)

Map's tables are BackendFormat resources since docs/plans/49. **The rules and the steps are BackendFormat's: read
[`docs/crud.md`](../docs/crud.md) first, and let the `add-table` skill (`.claude/skills/add-table`) do the work.** This page lists
only what Map adds on top of them: its own column helpers, its shared-object options, and the app's screens.

## Where a table lives

| What | File |
|---|---|
| The table (columns, owner, Trash, list indexes) | `apps/api/src/db/schema.ts`, with `table()` / `ref()` / `ownerId()` / `archived()` from `lib/crud/table.ts` |
| Its API (access, columns, relations, hooks) | `apps/api/src/resources/<name>.ts`, listed in `resources/index.ts`, mounted in `src/index.ts` |
| What a client may send (zod, `.strict()`) | `packages/map-shared/src/<name>.ts` (`<name>Create` / `<name>Update`) |
| Its fields' kinds and limits (zod and the app's types) | `packages/map-shared/src/data.config.ts` (see `data-config.md`) |
| The app's screens (labels, icon, panel, card, sidebar, Trash) | `apps/web/src/resources/resources.config.ts` (see `data-config.md`) |
| Migration | `npm run db:generate` → `apps/api/drizzle-v2/` → read it → `npm run db:migrate:local` |

The app keeps its own list store and request (`apps/web/src/lib/resource`, `lib/api/client.ts`; docs/plans/51), not BackendFormat's
TanStack client, so the data config still drives every screen.

## Map's options (the shared objects: projects, notes, folders, articles, maps)

What every one of them uses; copy from `resources/folders.ts` (the smallest) and the helpers in `resources/objects.ts`.

| Option | In the resource | What it does |
|---|---|---|
| Sharing | `access: 'shared'`, `shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t) }` | collaborators (reader/editor) through `object_right`, and public rows; added only by an accepted invitation |
| Delete with its people | `removeWith: invitationsOf('<name>')` | the row's rights and invitations go in the same batch |
| Answer shape | `serialize: sharedJson` | adds `access` and `editedByMe`, drops `editedBy` |
| Save conflicts | `versioned: { column: 'version', fields: [...], editedBy: 'editedBy' }` | a stale `baseVersion` → 409, nothing written |
| Order | `placeNew` in `beforeCreate`; the `ORDERED` list in `schema.ts` | a new row goes first in its list (`position`) |
| A parent | `projectId` / `folderId` columns (`ref(..., 'set null')`), `oneParent(...)` in `extra`, `belongsTo(..., { linkable: 'owner' })`, `oneParentAtATime` in `beforeUpdate` | in a project or a folder (at most one), only the caller's own |
| Explore | `exploreIndex(...)` in `extra`, `explore: true` in the data config | the row can show on Explore when public |
| Preview | `preview` column; `preview: '<field>'` in the data config | lists send plain text instead of the whole text |

Formatted text (`field.richText()`) is cleaned by the zod schema (`rich-text-policy.ts`, `sanitize-html.ts`) before the resource sees
it; show it with `RichTextField`, never `dangerouslySetInnerHTML` (lint error). Pictures in it are uploads (`POST /api/files`).

## Routes that are not CRUD

A normal Hono router in `apps/api/src/routes/<name>.ts`, mounted in `src/index.ts` (examples: `map-files.ts`, `comments.ts`,
`invitations.ts`). Map's social routes are built on `routes/social.ts` (the CRUD system's access rule, keyset pages). Every answer
that is a list has BackendFormat's shape, `{ items, nextCursor }`; the app's request in `apps/web/src/lib/api/*` reads `items`.

## Checklist

- [ ] The table in `schema.ts`, the resource in `resources/`, its zod schemas in `packages/map-shared`
- [ ] Its entries in `data.config.ts` and `resources.config.ts` (when the app shows it)
- [ ] Migration generated, read (only the new table), applied locally; `npm run check:indexes -w apps/api`
- [ ] `npm run check`
- [ ] Pushed to `main`: the deploy applies the migration to the real database (never `--remote` by hand)
