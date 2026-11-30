# 54 — The switch-over, then cleanup

**Goal:** production moves to the BackendFormat version in one short read-only window (B8): the data goes to `map-db-v2` and the
`FILES` bucket, the integration branch merges into `main`, the site comes back. Then the old pieces are removed and the docs
describe the new commands.
**Depends on:** 43–53. **Blocks:** nothing.
**Not in this plan:** new features (plan 42's server part comes after this).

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
2. Note the time (Time Travel bookmark of `map-db`); `wrangler d1 export DB --remote --output=old.sql`.
3. Run 48's script → `v2.sql` + report. **Stop** if the report shows unexpected losses.
4. `npx wrangler d1 migrations apply map-db-v2 --remote`, then `npx wrangler d1 execute map-db-v2 --remote --file=v2.sql`.
5. Board files and images are copied by the script (48 §2 step 5); check the report's counts.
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
