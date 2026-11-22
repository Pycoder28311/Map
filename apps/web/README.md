# @backendformat/web

React site (Vite, React Router, TanStack Query). Plain HTML pages with no styling. See the root README.

- `src/App.tsx` — homepage: signed-in email, or a Sign in button
- `src/routes/auth/` — sign-in, sign-up, forgot-password, reset-password, account
- `src/lib/auth-client.ts` — Better Auth React client (`useSession`, `signIn`, `signUp`, `signOut`)
- `src/lib/api.ts` — typed Hono client; `usePublicConfig()` says which sign-in options are on
- `src/lib/next.ts` — `safeNext()`: only same-site paths after sign-in
- `src/components/Turnstile.tsx` — bot check widget (shown only when its keys are set)
- `src/lib/query.ts` — the one React cache (TanStack Query)
- `src/lib/crud/` — the reusable CRUD frontend: `crudClient()` (typed hooks per table), `useCrudForm`,
  errors, `usePagedSource` · `src/components/crud/` — `CrudList`, `CrudTable`, `CrudForm`,
  `RelationSelect`, `MultiRelationSelect`, `ConfirmDelete`, `LoadMore`, `CrudError`
  ([docs/crud-frontend.md](../../docs/crud-frontend.md))
- `src/lib/resources.ts` — one `crudClient()` line per table
- `src/routes/demo/`, `src/routes/admin/demo-announcements.tsx` — the demo feature (uses all of the above)
- `src/components/ClearCacheOnUserChange.tsx` — empties the React cache when the user changes

`npm run dev` proxies `/api` to `wrangler dev` on port 8787, so start `npm run dev:api` too.

`npm test` — Vitest + Testing Library (`test/`, a fake API: no network) · `npm run e2e` — one
Playwright run through the demo pages against `wrangler dev` with the local database (`e2e/`).
