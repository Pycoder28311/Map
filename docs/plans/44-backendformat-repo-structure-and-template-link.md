# 44 — BackendFormat's folder layout and the template link

**Goal:** Map's repository gets BackendFormat's layout (`apps/api`, `apps/web`, `packages/*`, `scripts/`) and shares its git history
(B2), so later plans adopt BF's files one by one and template fixes merge in with `npm run update-template`. **Behaviour does not
change**: the same Worker, database, buckets and website as today.
**Depends on:** 43. **Blocks:** 45–54.
**Not in this plan:** adopting BF's runtime code (45+), any migration, any change to the data.

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | First a commit that only **moves** Map's folders (`git mv`), then the **merge** of the template | `git log --follow` keeps every file's history; the merge's conflicts are only about BF vs Map files |
| P2 | Where both repos have a file at the same path, **Map's version is kept in this plan** and BF's is adopted in the plan that rewrites that part (list in §2) | nothing changes behaviour here; `git show template/main:<path>` shows BF's version any time |
| P3 | `packages/shared` → `packages/map-shared` (name stays `@map/shared`); BF's `packages/shared` (`@backendformat/shared`) arrives as it is | 43 P3 |
| P4 | Dependency versions: **BF's** where BF's code needs them (`react-router` 8, `@tanstack/react-query`, `@better-auth/passkey`, `vitest` and `typescript` aligned in one lockfile) | one `node_modules`, one lockfile |
| P5 | Workers Builds keeps **manual migrations** until plan 54 | 43 P5 |

## 1 — Steps

1. Clean start: the stray `package-lock.json` change on the branch is committed or dropped; all of Map's tests pass on `main`.
2. **Move** (one commit, no content change):
   - `backend/` → `apps/api/`, `app/` → `apps/web/` (with `src-tauri/`), `packages/shared/` → `packages/map-shared/`
   - fix the relative paths that break: `wrangler.jsonc` (`assets.directory: ../web/dist`, `$schema`), `tsconfig` references,
     `tauri.conf.json` (`frontendDist`, `devUrl` stay), root `package.json` `workspaces: ["apps/*", "packages/*"]`, the Vite proxy.
3. **Join the template:**
   ```bash
   git remote add template https://github.com/Pycoder28311/BackendFormat.git
   git fetch template main
   git merge --allow-unrelated-histories template/main
   ```
   Resolve per §2. The root `package.json` takes BF's `"template"` field and scripts (`dev:web`, `dev:api`, `build`, `check`,
   `update-template`…), plus Map's `tauri` script.
4. **Names (BF's `init-site`, by hand where it would touch Cloudflare):** Worker `map`, `APP_NAME` "Map", D1 `map-db` with its
   current id, buckets `BUCKET` (growme-images) and `BOARDS` (map-boards). The duplicate `map_boards` binding (`remote: true`) is
   removed if nothing reads it (checked by grep).
5. **Rate-limit ids (B9):** every namespace gets a new id that is not 1001/1002 (GrowMe), not 2001–2005 (Map today, BF template):
   e.g. `3001` AUTH_STRICT, `3002` AUTH_EMAIL, `3003` API_GENERAL, `3004` ADMIN, `3005` USER_LOOKUP, `3006` COMMENTS,
   `3007` SOCIAL_WRITES. You confirm in the Cloudflare dashboard that no other Worker of the account uses them.
6. **Versions (P4):** `react-router-dom` 7 → `react-router` 8 (imports change from `react-router-dom` to `react-router`; the route
   tree stays), TypeScript and Vitest aligned with BF's, `npm install` once at the root.
7. **Lint and CI:** BF's `.oxlintrc.json`, `.github/workflows/tests.yml` (manual run only), `scripts/build.mjs`.
8. **Workers Builds settings** (you, in the dashboard, at the moment this PR merges):

   | Setting | Value |
   |---|---|
   | Root directory | `/` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy --config apps/api/wrangler.jsonc` (no `db:migrate:remote` yet, P5) |

## 2 — Files at the same path in both repos

| Path (after the move) | This plan keeps | Adopted from BF in |
|---|---|---|
| `apps/api/package.json`, `tsconfig.json` | merged: Map's deps + BF's scripts | 44 |
| `apps/api/wrangler.jsonc` | Map's bindings and vars, BF's comments and `keep_vars` | 45 |
| `apps/api/src/index.ts` | Map's | 45 |
| `apps/api/src/middleware/*`, `lib/env.ts`, `lib/config.ts`, `lib/errors.ts`, `lib/email.ts` | Map's | 45, 46 |
| `apps/api/src/db/schema.ts`, `auth-schema.ts`, `drizzle/` | Map's (BF's `0000_init`/`0001_files` **removed**: they must never run on `map-db`) | 46, 48 |
| `apps/api/src/emails.ts`, `better-auth.config.ts` | Map's | 46 |
| `apps/web/src/main.tsx`, `index.html`, `vite.config.ts` | Map's | 51, 52 |
| `apps/web/src/lib/auth-client.ts` | Map's | 52 |
| `apps/web/src/lib/api.ts` (BF) next to `lib/api/` (Map) | both; Map's imports pinned to `lib/api/index` style paths so the two names never collide | 51 |
| `README.md`, `.gitignore` | merged | 54 |

BF files with no Map counterpart (`lib/crud/*`, `auth/*`, `routes/*`, `components/crud/*`, `docs/*`, `scripts/*`, tests) come in
as they are; they are not mounted or imported yet.

## 3 — Checks

- `npm run typecheck`, `npm run lint`, `npm test` (Map's tests and BF's tests both green), `npm run build`.
- `npm run dev:api` + `npm run dev:web`: sign in, open a note, an article, a map, save the map. `npm run tauri dev` starts.
- `git log --follow apps/api/src/db/schema.ts` shows its old history; `npm run update-template -- --check` says "up to date".
- After merge: the live site answers exactly as before (sign in, lists, a map save).
