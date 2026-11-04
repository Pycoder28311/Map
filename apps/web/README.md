# @backendformat/web

React site (Vite, React Router, TanStack Query, Tailwind). See the root README for setup.

- `src/lib/auth-client.ts` — Better Auth React client (`useSession`, `signIn`, `signUp`, `signOut`)
- `src/lib/api.ts` — typed Hono client; types come from `@backendformat/api`
- `src/routes/account.tsx` — example: sign in/up and notes through the API

`npm run dev` proxies `/api` to `wrangler dev` on port 8787, so start `npm run dev:api` too.
