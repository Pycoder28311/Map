# @backendformat/web

React site (Vite, React Router, TanStack Query). Plain HTML pages with no styling. See the root README.

- `src/App.tsx` — homepage: signed-in email, or a Sign in button
- `src/routes/auth/` — sign-in, sign-up, forgot-password, reset-password, account
- `src/lib/auth-client.ts` — Better Auth React client (`useSession`, `signIn`, `signUp`, `signOut`)
- `src/lib/api.ts` — typed Hono client; `usePublicConfig()` says which sign-in options are on
- `src/lib/next.ts` — `safeNext()`: only same-site paths after sign-in
- `src/components/Turnstile.tsx` — bot check widget (shown only when its keys are set)
- `src/lib/query.ts` — the one React cache (TanStack Query) · `src/lib/crud-client.ts` — hooks for
  any CRUD table (`useCrudList`, `useCrudItem`, `useCrudCreate`, `useCrudUpdate`, `useCrudRemove`)
- `src/components/ClearCacheOnUserChange.tsx` — empties the React cache when the user changes

`npm run dev` proxies `/api` to `wrangler dev` on port 8787, so start `npm run dev:api` too.
