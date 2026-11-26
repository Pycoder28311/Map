# @backendformat/web

React site (Vite, React Router, TanStack Query). Plain HTML pages with no styling. See the root README.

- **`src/lib/texts.ts` — every text the site shows**, in one place (change the wording or the language there). Error messages come from it by the API's `code`. Form-rule messages: `packages/shared/src/messages.ts`
- `src/App.tsx` — homepage: signed-in email, or a Sign in button
- `src/routes/auth/` — sign-in, sign-up, forgot-password, reset-password, account
- `src/lib/auth-client.ts` — Better Auth React client (`useSession`, `signIn`, `signUp`, `signOut`)
- `src/lib/api.ts` — typed Hono client (the security log, shown only when `appConfig.securityLog`; CRUD tables use `crudClient`)
- `src/lib/app-config.ts` — `appConfig`: which sign-in options are on, read from the tag the Worker
  writes into the page (in development the Vite plugin in `vite.config.ts` adds the same tag)
- `src/lib/admin-status.ts` — `useAdminStatus()`: admin / active admin / passkey session, from the
  session (the shared `isActiveAdmin` rule; display only, the server checks every request)
- `src/lib/next.ts` — `safeNext()`: only same-site paths after sign-in
- `src/components/Turnstile.tsx` — bot check widget (shown only when its keys are set)
- `src/lib/query.ts` — the one React cache (TanStack Query)
- `src/lib/crud/` — the reusable CRUD frontend: `crudClient()` (typed hooks per table), `useCrudForm`,
  errors, `usePagedSource` · `src/components/crud/` — `CrudList`, `CrudTable`, `CrudForm`,
  `RelationSelect`, `MultiRelationSelect`, `ConfirmDelete`, `LoadMore`, `CrudError`
  ([docs/crud-frontend.md](../../docs/crud-frontend.md))
- `src/lib/crud/draft.ts`, `leave.ts` — form drafts (`draftKey`) and "unsaved changes" warning (`warnOnLeave`)
- `src/lib/safe-url.ts`, `src/components/SafeLink.tsx` — links from data: only http/https, checked again when shown
- `src/lib/resources.ts` — one `crudClient()` line per table (an example in the comment; `files`: your uploads)
- `src/lib/files.ts`, `src/components/FileUpload.tsx` — uploads (on when the API has the FILES bucket)
- `src/main.tsx` — the routes: add your pages there (`RequireAuth` / `RequireAdmin` around them)
- `src/components/ClearCacheOnUserChange.tsx` — empties the React cache when the user changes
- **Error pages** — one generic page for every status, texts in `src/lib/error-page.ts`:
  - `src/components/ErrorPage.tsx` — `<ErrorPage status={404 | 403 | 401 | 0 | 500…} />` (`inline` inside
    another page; custom `title` / `message` / extra actions)
  - `src/components/ApiErrorPage.tsx` — the page for a failed API request (`<ApiErrorPage error={q.error} />`)
  - `src/components/RouteError.tsx` — the router's `errorElement`: any page that crashes
  - unknown addresses → 404 (`NotFound`, the last route); no permission (`RequireAdmin`) → 403
  - only fixed texts are shown: never a server message or error details (those go to the console)
- **React context** — `src/lib/create-context.ts`: `createStrictContext<T>(name)` → `[Provider, useHook]`
  (the hook throws outside its Provider) · `src/context/app-context.ts` + `AppProvider.tsx`: the app
  context, wrapped around the whole site in `main.tsx`, read with `useAppContext()`. Set up only: no
  page uses it yet. For small shared UI state (theme, sidebar…), never API data (TanStack Query) or secrets

`npm run dev` proxies `/api` to `wrangler dev` on port 8787, so start `npm run dev:api` too.

`npm test` — Vitest + Testing Library (`test/`, a fake API: no network) · `npm run e2e` — one
Playwright run (sign-up, sign-in, passkey, admin gate) against `wrangler dev` with the local database (`e2e/`).
