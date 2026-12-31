# Map — rules for working on this repo

Map is a site built on the **BackendFormat** template (docs/plans/43–54): `apps/api` (Hono on Cloudflare Workers, D1, R2, Better
Auth), `apps/web` (React + Vite, also the Tauri desktop app), `packages/shared` (`@backendformat/shared`) and
`packages/map-shared` (`@map/shared`, Map's zod schemas and data config). Commands: `COMMANDS.md`.

## Never

- **Never run anything against the real database or buckets**: no `--remote`, no `db:migrate:remote`, no `wrangler deploy`, no
  `wrangler secret`. The real database changes only when the user's push to `main` deploys (its deploy command applies the
  migrations). Local only: `npm run db:migrate:local`, `wrangler dev`, `wrangler d1 ... --local`.
- Never commit secrets: `apps/api/.dev.vars`, `.secrets.production.json`, database exports (`*.sql` backups hold every account).
- Never change BackendFormat's shared code (`apps/api/src/lib/crud`, `auth/`, `middleware/`, the `lib/` folders of both apps,
  `packages/shared` except its `site.ts`) for a Map-only reason: a change there must be a fix every site wants (then it belongs in
  the template too). Map's choices go in the files made for them: `packages/shared/src/site.ts`, `apps/web/src/lib/texts.ts`,
  `apps/api/src/emails.ts`, `wrangler.jsonc`, `schema.ts`, `resources/`, `routes/`, pages, `packages/map-shared`. `npm run update-template -- --check` must keep working.

## Tables and API

- A new or changed table: `docs/crud.md` and the `add-table` skill, plus Map's options in `instructions/adding-a-resource.md`
  (shared objects, parents, order, Explore). The app's screens for it: `instructions/data-config.md`.
- Every list answer has BackendFormat's shape `{ items, nextCursor }`; the app's requests (`apps/web/src/lib/api/*`) read `items`.
- The owner always comes from the session, never from a request body; someone else's row behaves like a missing one (404).
- New variables or bindings: `wrangler.jsonc` (production), `.dev.vars.example` (names only), and `apps/api/src/lib/env.ts`.

## Frontend

- The app keeps its own list store and request (`apps/web/src/lib/resource`, `lib/api/client.ts`), not TanStack Query
  (docs/plans/51). BackendFormat's components (`ErrorPage`, `ConfirmDelete`, `LoadMore`, `CrudError`…) are used with Map's look.
- Buttons are Map's components (`components/ui/buttons`: `Button`, `IconButton`, `ButtonLink`, `NavButton`); a bare `<button>`
  fails `buttons.test.ts`. Text the user wrote is shown through the editor, never `dangerouslySetInnerHTML`.
- Icons come from `components/ui/icons/icons.ts`, named for their use (`DeleteIcon`, `CloseIcon`); never import `react-icons`
  elsewhere (`icons.test.ts`). A new icon is added there first; one already there is reused.
- Loading: `<Loading />` or `useLoading(busy)` (`components/ui/loading`: one hourglass in the middle of the screen), never a "Loading…" text of
  its own. New decorative elements keep the hourglass's pixel style: `instructions/pixel-style.md`.
- Sizes: `max-w-sm`/`-lg`/`-xl` and `gap-sm` etc. are Map's spacing tokens (`styles/tokens.css`: `--spacing-sm` is 4px), not
  Tailwind's container widths; use rem values (`max-w-[24rem]`), as `Modal` does.
- Links the user wrote open through `openInNewTab` (`lib/urls.ts`), which refuses `javascript:` and similar addresses.

## Checks

- `npm run check` (typecheck + lint + every test). `buttons.test.ts` lists three files with a bare `<button>` from before the
  move (TableTools, StyleChips, BigCreateButton). The API's Workers tests can time out when every workspace runs at once: run
  `npm run test -w apps/api` alone before calling one a failure.
- In a real browser: `apps/web/e2e/` (how to start the local Worker for it: the top of `map.e2e.ts`), `npm run e2e -w apps/web`.
- Request costs: `docs/request-costs.md`; `apps/api/test/map/request-costs.test.ts` fails when a common request costs more.
