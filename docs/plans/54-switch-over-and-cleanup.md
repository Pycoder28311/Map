# 54 — The switch-over, then cleanup

**Goal:** production moves to the BackendFormat version in one short read-only window (B8): the data goes to `map-db-v2` and the
`FILES` bucket, the integration branch merges into `main`, the site comes back. Then the old pieces are removed and the docs
describe the new commands.
**Depends on:** 43–53. **Blocks:** nothing.
**Not in this plan:** new features (plan 42's server part comes after this).
**Status:** the parts that need no live access are done on `backendformat-migration` (§4). §0, §1 and §2's dated items need the
live account and are run by you, step by step (§1 has the exact commands).

**Safety:** on the integration branch the binding `DB` is `map-db-v2`. A command for the OLD database names it: `map-db`. A
`wrangler d1 ... DB --remote` there would act on the new one.

## 0 — Before the day (you, with the plan's checklist)

| What | Where |
|---|---|
| `map-db-v2` created, its id in `wrangler.jsonc` on the integration branch | `npx wrangler d1 create map-db-v2` |
| `FILES` bucket (and its domain, if any) | 50 §1 |
| Turnstile widget, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | 46 |
| A verified email domain, `EMAIL_FROM` | 46 open item 1 |
| `BETTER_AUTH_SECRET` unchanged, `ADMIN_EMAILS` empty | 46 |
| Rate-limit ids confirmed unused | 44 step 5 |
| Third rehearsal of 48's script on a fresh export, timing noted | 48 |
| Workers Builds deploy command: `npm run db:migrate:remote && npx wrangler deploy --config apps/api/wrangler.jsonc` | 43 P5 (from now on, as BF) |
| A quiet hour picked; a short notice on the site the day before | |

## 1 — The window (runbook)

1. `MAINTENANCE = "read-only"` on the live Worker (dashboard var): writes answer 503, reading and signing in work.
2. Note the time, then export the OLD database by name (in `apps/api`, on the integration branch):
   `npx wrangler d1 time-travel info map-db` (the bookmark), `npx wrangler d1 export map-db --remote --output=migration/old.sql`.
3. Run 48's script (`apps/api/scripts/migrate-to-v2.ts`, details at its top):
   `npm run migrate:v2 -- plan --out migration` → `sh migration/download.sh` (old board files and images), then
   `npm run migrate:v2 -- build --out migration --site https://map.kopotitore.workers.dev --images-url https://images.testingggg.lol --images-folder map`
   → `migration/v2/*.sql`, `migration/upload.sh`, `migration/report.md`. **Stop** if the report shows unexpected losses.
4. `npx wrangler d1 migrations apply map-db-v2 --remote`, then each `migration/v2/*.sql` in order:
   `npx wrangler d1 execute map-db-v2 --remote --file=<part>`.
5. `sh migration/upload.sh` (board files → `map-boards`, images → `map-files`); check the report's counts.
6. Merge the integration branch into `main` → Workers Builds deploys the new Worker bound to `map-db-v2` (its migrations are
   already applied: the migrate step does nothing).
7. Smoke test (10 min): sign in with an existing account (session still valid), each object kind opens, an image shows, a map
   opens and saves, a shared object as its reader, Explore, an old `/article/<int>` link, the desktop app.
8. `MAINTENANCE = ""`. Announce.

**Rollback** (decided within 1 hour): redeploy the last old commit (bound to `map-db`), `MAINTENANCE = ""`. The old database was
never written, so nothing is lost but what was written on v2 since step 8.

## 2 — After (each a small PR on `main`)

| When | What |
|---|---|
| +1 day | Read Workers Logs: errors, 404s on old URLs, CPU time, D1 reads (compare with `docs/request-costs.md`) |
| +30 days | Delete `map-db` (keep `old.sql` offline, private); delete old board keys and `growme-images/map/*`; remove `BUCKET`, `IMAGES_URL`, `IMAGES_FOLDER` |
| +60 days | Remove `legacy_id`, `POST /api/legacy-ids`, the redirects and the browser-storage translation |
| at once | Docs: `COMMANDS.md` → BF's commands (`npm run dev:api`, `dev:web`, `check`, `db:generate`, deploy); `instructions/adding-a-resource.md` and `data-config.md` → BF's `docs/crud.md` + the `add-table` skill (with Map's options); `backend-setup.md` → BF's README sections; a `CLAUDE.md` with these rules |
| at once | `npm run update-template -- --check` works; the template stays the source of the shared code |

## 3 — Done when

43 §5 is true, and a week passes with no data issue reported.

## 4 — Done before the day (on the integration branch)

| What | Where |
|---|---|
| `COMMANDS.md` → BackendFormat's commands (`dev:api`, `dev:web`, `check`, `db:generate`, `db:migrate:local`, deploy by push), plus Map's (`tauri`, `e2e`, `update-template`) | `COMMANDS.md` |
| `adding-a-resource.md` → BackendFormat's `docs/crud.md` + the `add-table` skill, keeping only Map's options (shared objects, parents, order, Explore, preview) | `instructions/adding-a-resource.md` |
| `data-config.md`: says it feeds the app only (plan 51 kept Map's client); database steps are BF's (`db:generate`, local, deploy) | `instructions/data-config.md` |
| `backend-setup.md` → the README's sections, keeping Map's resources, settings, outside services and the account move | `instructions/backend-setup.md` |
| A `CLAUDE.md` with these rules (never `--remote`, template code, tables, Map's look, checks) | `CLAUDE.md` |
| `npm run update-template -- --check` works ("Up to date") | — |
| The OLD database is named in every command (`map-db`), here and in the script's header | §1, `scripts/migrate-to-v2.ts` |

Moved to "+30 days": `.dev.vars.example`'s `IMAGES_URL` / `IMAGES_FOLDER` (the code no longer reads them; only the migration
script takes them, as arguments) and the old migrations folder `apps/api/drizzle` (the old database's; v2's are `drizzle-v2`).

**Rehearsal on real data (2026-12-05).** A fresh export of `map-db` (25 KB) → `plan` (4 files read from the real R2) → `build
--local` → loaded into a separate local D1 with `wrangler dev`: every check passed, every row kept (2 users, 2 projects, 4 notes,
2 folders, 2 articles, 1 map, 2 layouts, 3 images → `file`, 16 legacy ids), no address left unresolved. In the browser, a reader of
every live row opened each one (the map's board file 200), the old `article:5` address reached its article, and the 3 images were
served (no row uses them: uploads never placed). Building took under a second; the window is mostly the smoke test.

