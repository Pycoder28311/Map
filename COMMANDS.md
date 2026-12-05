# Commands

The commands you need most, all run at the repo root (`Map/`). Since docs/plans/54 they are BackendFormat's (the template's
README has the long version: "Development", "Database", "Deploying", "Backups", "Checks").

| # | What | Command |
|---|---|---|
| 1 | Install everything (once, and after a pull that changed a `package.json`) | `npm install` |
| 2 | Run the website on the **live** data | `npm run dev:web` → http://localhost:5173 (`/api` goes to the live site) |
| 3 | …or on local data: the local API, then the website (two terminals) | `npm run dev:api` (http://localhost:8787), then `API_PROXY=local npm run dev:web` |
| 4 | Run the desktop app | `npm run tauri dev` (not while `dev:web` is running: both use port 5173) |
| 5 | Change the database | edit `apps/api/src/db/schema.ts` → `npm run db:generate` → read the new SQL in `apps/api/drizzle-v2/` → `npm run db:migrate:local` |
| 6 | Checks (typecheck + lint + every test) | `npm run check` |
| 7 | End-to-end run in a real browser | see the top of `apps/web/e2e/map.e2e.ts`, then `npm run e2e -w apps/web` |
| 8 | Deploy | push to `main` (Workers Builds) |
| 9 | Template updates (BackendFormat) | `npm run update-template -- --check`, then `npm run update-template` |

- **1:** add packages to one workspace, never inside its folder: `npm install <pkg> -w apps/web` (or `-w apps/api`).
- **2:** real accounts and real data: what you change in the local website is changed on the live site.
- **3:** needs `apps/api/.dev.vars` (copy `apps/api/.dev.vars.example`; a random `BETTER_AUTH_SECRET`), and the local tables once:
  `npm run db:migrate:local`. Without it every `/api` request answers `500 SERVER_MISCONFIGURED`.
- **5:** the deploy applies new migrations to the real database first (its deploy command runs `db:migrate:remote`), so never run
  `--remote` by hand. A migration that deletes or renames: `npx wrangler d1 export DB --remote --output=backup.sql` in `apps/api`
  first, and note the time (D1 Time Travel can go back to it; README "Backups").
- **6:** the build doesn't run the checks unless asked: `npm run build:tested` / `deploy:tested` locally, or `[run tests]` in the
  last commit message of a push.
- **8:** Workers Builds settings: root directory `/`, build `npm run build`, deploy
  `npm run db:migrate:remote && npx wrangler deploy --config apps/api/wrangler.jsonc`. By hand: `npm run deploy`.
- **Production secrets:** fill `apps/api/.secrets.production.json` (git-ignored), then `npm run secrets:production -w apps/api`.

More: [`README.md`](README.md) (setup, deploy, backups, checks), [`apps/api/README.md`](apps/api/README.md) (every variable and
secret), [`docs/crud.md`](docs/crud.md) (tables and their API), [`instructions/adding-a-resource.md`](instructions/adding-a-resource.md)
(what Map adds to it) and [`instructions/backend-setup.md`](instructions/backend-setup.md) (Map's own Cloudflare resources).
