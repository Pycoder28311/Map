# Map

**Map** is built on the [BackendFormat](https://github.com/Pycoder28311/BackendFormat) template and shares its git history
(`npm run update-template`). The move onto it happens in steps: [docs/plans/43](docs/plans/43-backendformat-charter-and-inventory.md)
to [54](docs/plans/54-switch-over-and-cleanup.md). **Until plan 54, Map's own commands apply: [COMMANDS.md](COMMANDS.md)**, and
the template's parts that Map doesn't use yet are kept but not built, type-checked or tested (plan 44).

| Folder | What |
|---|---|
| `apps/api` | the Worker (package `backend`) |
| `apps/web` | the website and the desktop app (package `app`, Tauri in `src-tauri`) |
| `packages/map-shared` | Map's shared code (`@map/shared`) |
| `packages/shared` | the template's shared code (`@backendformat/shared`) |

The rest of this file is the template's own README.

---

# BackendFormat

A reusable starting point for websites: React website + Cloudflare Worker API in one npm workspace,
with sign-in (password, Google, passkeys), an admin gate, a reusable CRUD system and caching.
It starts empty: no tables of its own besides the sign-in ones, no example pages. Copy it, run
`npm run init-site` and add your tables ([Start a new site](#start-a-new-site)).

| Folder | What | Main libraries |
|---|---|---|
| `apps/web` | React site (Vite) | React, React Router, TanStack Query, Tailwind, Better Auth client, Hono typed client |
| `apps/api` | Cloudflare Worker | Hono, Drizzle ORM (D1), Better Auth, Zod — see [apps/api/README.md](apps/api/README.md) |
| `packages/shared` | Code used by both | Account rules (password, email, name), the rules of each table's forms (zod) |

**Adding tables:** the reusable CRUD system (`apps/api/src/lib/crud`) gives a table list / get /
create / update / remove with security, pagination, relations and generated indexes —
see [docs/crud.md](docs/crud.md). Its frontend (typed hooks, forms, lists, tables, relation pickers)
is reusable too: one line per table — see [docs/crud-frontend.md](docs/crud-frontend.md). The
`add-table` skill (`.claude/skills/add-table`) walks through it. D1 rows read / written by every
request: [docs/request-costs.md](docs/request-costs.md).

In production **one Worker** serves everything: `/api/*` runs Hono, every other path is the React build.
The site and the API share one origin, so Better Auth cookies need no CORS setup.

## Website pages

| Page | What it does |
|---|---|
| `/` | "You are logged in as …" with your email, or a Sign in button |
| `/auth/sign-in` | Email and password; "Forgot password?" opens the alternatives |
| `/auth/alternatives` | The other ways in: email code, reset password, passkey, Google (each when on) |
| `/auth/email-code` | Emails a 6-digit code, then signs in with it (`EMAIL_CODES`) |
| `/auth/sign-up` | Create an account; you're signed in right away |
| `/auth/forgot-password` | Emails a reset link (email on) — the only email the site sends |
| `/auth/reset-password` | Opened from the reset email |
| `/profile` | The user page: name, password, passkeys, signed-in devices, security activity, sign out, delete |

Pages are plain HTML with no styling, and only show the options that are switched on. The Worker
writes which ones are on into the page itself (`<script id="app-config" type="application/json">`),
so no request is needed for it. Every rule is enforced by the API, not by the pages.

The API answers only what the pages use: **23 requests** of Better Auth with email and Google set
up, 20 with only one of them, 17 with neither, plus the CRUD routes of the tables you add.
Switching on the security log (`"SECURITY_LOG": true` in `apps/api/wrangler.jsonc`, off by
default) adds 1: `GET /api/me/events`. Admin-only routes live under `/api/admin/*` and answer 404
to anyone who isn't an admin (apps/api/README.md, "Admin"). Anything else is the same 404 as an
unknown path.

## Start a new site

1. Copy this repository by cloning it, so the copy shares its history and can take its fixes later
   ([Template updates](#template-updates)):
   ```bash
   git clone https://github.com/Pycoder28311/BackendFormat.git my-site && cd my-site
   git remote rename origin template      # the template stays reachable as "template"
   git remote add origin <your new, empty repository>
   git push -u origin main
   ```
2. `npm install`
3. Give the copy its own Cloudflare names, so it never shares the template's Worker, database or
   rate-limit counters:
   ```bash
   npm run init-site -- --name my-site --app-name "My Site"
   npm run init-site -- --create-db     # creates the D1 database (logs in to Cloudflare) and saves its id
   ```
4. Local development: [First-time setup](#first-time-setup).
5. Cloudflare: Workers & Pages → Create → Import a repository, with the settings in
   [Deploying to Cloudflare](#deploying-to-cloudflare). Then the Worker's Settings → Variables and
   Secrets: at least `BETTER_AUTH_URL` (your site's address), `BETTER_AUTH_SECRET` (32+ random
   characters, e.g. `openssl rand -base64 32`) and the two Turnstile keys (required on a public
   site). Optional: Google, email (Resend), `ADMIN_EMAILS`. The full list:
   [apps/api/README.md](apps/api/README.md#variables-and-secrets-cloudflare--worker--settings--variables-and-secrets).
6. Your site's choices: `packages/shared/src/site.ts` (session lengths, limits, uploads, cache times),
   `packages/shared/src/caching.ts` (per table: React cache or also Cloudflare's), the
   texts in `apps/web/src/lib/texts.ts` and `packages/shared/src/messages.ts` (another language:
   translate the values there), the emails in `apps/api/src/emails.ts`. Uploads:
   `npm run init-site -- --create-bucket`.
7. Add your tables with the `add-table` skill, or by hand: [docs/crud.md](docs/crud.md).

## Template updates

Fixes and new features of this template reach a site with one command, a normal git merge:

```bash
npm run update-template -- --check   # what is new in the template
npm run update-template              # merge it (your changes stay), npm install if needed
npm run check                        # then test, and push
```

The template's address is in the root `package.json` (`"template"`). A site made with GitHub's
"Use this template" has its own history: connect it once with
`npm run update-template -- --connect <template commit you started from>`.

To keep updates painless, change the template's shared code (`lib/crud`, `auth/`, `middleware/`,
`lib/` in both apps) only when it is a fix every site wants, and then fix it in the template too.
Site-specific choices live in files made for them: `site.ts`, `texts.ts`, `messages.ts`, `emails.ts`,
`wrangler.jsonc`, `schema.ts`, `resources/`, your routes and pages. If the template changes one of
them too, git asks you to resolve the conflict.

## First-time setup

```bash
npm install                                   # once, at the root (one node_modules, one lockfile)
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then put a random BETTER_AUTH_SECRET (32+ chars) in it
npm run db:migrate:local                      # create the tables in the local D1
```

## Development

Two terminals:

```bash
npm run dev:api   # wrangler dev on http://localhost:8787 (local D1)
npm run dev:web   # Vite on http://localhost:5173 — open this one; it proxies /api to the Worker
```

## Database (Drizzle + D1)

1. Edit `apps/api/src/db/schema.ts`
2. `npm run db:generate` → writes SQL to `apps/api/drizzle/`
3. `npm run db:migrate:local` (and `npm run db:migrate:remote` for production)

Auth tables live in `apps/api/src/db/auth-schema.ts` and are generated by Better Auth:
after changing auth options/plugins (in both `src/auth.ts` and `better-auth.config.ts`) run
`npm run auth:generate`, then `npm run db:generate`.

## Deploying to Cloudflare

Every push to `main` deploys through Workers Builds:

| Setting | Value |
|---|---|
| Root directory | `/` |
| Build command | `npm run build` |
| Deploy command | `npm run db:migrate:remote && npx wrangler deploy --config apps/api/wrangler.jsonc` |

The deploy applies new migrations to D1 first.

**Tests before a deploy, only when asked.** The build doesn't run the tests by default. Put
`[run tests]` in the commit message (the last commit of the push) and the build runs
`npm run check` first. If anything fails, the build stops and Cloudflare doesn't deploy. The tests
use a local Workers runtime and a throw-away D1, so they cost 0 Cloudflare reads and writes; the build
takes about 2 minutes longer. Variables and secrets are listed in
[apps/api/README.md](apps/api/README.md#variables-and-secrets-cloudflare--worker--settings--variables-and-secrets).

## Backups and restoring the database

D1 keeps its own history (**Time Travel**): the database can go back to any minute of the last
30 days. Nothing to set up, and it costs nothing until it is used.

| When | Command (in `apps/api`) |
|---|---|
| See the bookmark for a moment, e.g. before a change | `npx wrangler d1 time-travel info DB --timestamp=2026-11-26T10:00:00Z` |
| Go back to that moment (**everything after it is lost**) | `npx wrangler d1 time-travel restore DB --timestamp=2026-11-26T10:00:00Z` |
| A copy on your computer, before a risky migration | `npx wrangler d1 export DB --remote --output=backup.sql` |
| Load such a copy into a NEW database | `npx wrangler d1 execute <new-db> --remote --file=backup.sql` |

Before a migration that deletes or renames anything, run the export and note the time. If
something goes wrong, restore to that time, fix the migration, and deploy again. A restore puts
back the data but not the code: deploy the matching code too. Keep `backup.sql` private (it holds
every account) and out of git.

## Checks

Nothing runs these on its own. When you want them:

| How | What runs |
|---|---|
| `npm run check` | typecheck + lint + all tests, on your computer |
| `npm run build:tested` / `npm run deploy:tested` | the same, then the build (and the deploy); stops if a check fails |
| `[run tests]` in the commit message | the same, in Cloudflare's build, before the deploy (see above) |
| GitHub → Actions → **Tests** → Run workflow | the same, on GitHub's machines (`.github/workflows/tests.yml`), never on a push |

```bash
npm run typecheck   # all workspaces (also writes apps/api/dist-types for the typed client)
npm run lint
npm run build
npm test              # both apps:
                      #   apps/api: auth + CRUD tests in a local Workers runtime (no internet, no remote database)
                      #   apps/web: hooks and components in jsdom with a fake API (no network)
npm run e2e -w apps/web   # one browser run: sign-up, sign-in, passkey, admin gate (apps/web/e2e/auth.e2e.ts)
```
