# 48 — The new schema with UUIDs, and the data migration

**Goal:** Map's tables are written BF's way (`table()`, UUID ids, `WITHOUT ROWID`, generated indexes) in a **new database**
(`map-db-v2`), and a script turns an export of today's `map-db` into its content: every id, every reference, every link inside
text and every board file rewritten (B1, 43 §3). The script is rehearsed until it is boring. Production is not touched (54 runs it).
**Depends on:** 47. **Blocks:** 49–54. Merges into the integration branch (43 P1).
**Not in this plan:** the resources and routes (49, 50), the switch itself (54).
**Status:** built on the integration branch (§4). Your two rehearsals on real exports (§3) are still to do: the steps are in the head
of `apps/api/scripts/migrate-to-v2.ts`.

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | **New D1 database `map-db-v2`** with one fresh `0000_baseline` migration; the old `map-db` and its migrations 0000–0020 stay as they are | rollback is a binding change; no table rebuilds on live data (43 P2) |
| P2 | The transform runs **on your computer** (Node script) on a `wrangler d1 export` file, writes an SQL file for v2, and a report | repeatable, testable offline, nothing half-done on the server |
| P3 | The auth tables (`user`, `session`, `account`, `verification`, `passkey`, `auth_event`) are copied **as they are** | their ids are already text; sessions keep working |
| P4 | A `legacy_id (table, old_id, new_id, user_id)` table in v2, kept 60 days | old URLs and browser storage are translated (43 P7) |
| P5 | Board files get **new keys**; old files stay in R2 until 54's cleanup | the old database's keys keep working for a rollback |

## 1 — The schema (`apps/api/src/db/schema.ts`)

projects, notes, folders, articles, maps, layouts, object_right (G1), follows, invitations, messages, message_replies, comments,
file (BF's, replacing images), legacy_id; plus BF's auth tables. Each with:
- `id()` UUID, `ownerId()`, the fields with the same columns and defaults as today, BF options from 47 (`trash`, `order`,
  `versioned`, shared access) and the `lists` the pages use (each list one index);
- parents and attachments as foreign keys (47 G8, G9); CHECKs kept (`object_rights_role`, `follows_not_self`, `invitations_*`,
  `comments_depth`, …);
- the cleanup triggers for rights and invitations, written by `db:generate` for each shared table.

`npm run db:generate` writes `0000_baseline.sql`; `npm run check:indexes` passes.

## 2 — The script (`apps/api/scripts/migrate-to-v2.mjs`)

Input: `old.sql` (`wrangler d1 export DB --remote --output=old.sql`, kept off git). Steps:
1. Load `old.sql` into a local SQLite file; read every table.
2. A new UUID for every row of the 12 Map tables and of `images`; fill `legacy_id`.
3. Rewrite every reference (43 §3): parents → `projectId`/`folderId`; attachments; `branch_of`, `forked_from`; rights and
   invitations' `object_id`; messages, replies, comments; layout panes (`note:5` → `note:<uuid>`).
4. Rewrite text: `#mapl:` object and message links (`link-href.ts` parses and writes them, so the format is never guessed),
   image addresses → the new file address (`fileUrl`), ids inside `autolinkers` and `infobox` JSON. The rich-text sanitizer runs
   on the result: the output must be what the server would have stored.
5. Board files: first the board codec (`app/src/features/board/boardCodec.ts` + `types.ts`, pure code) moves to
   `packages/map-shared`, and gets **file version 3**: a node's `ref.id` becomes a text id (version 2 writes it as a binary integer);
   it still reads versions 1–2. Then for every map with a file: read it from R2, decode, rewrite `ref` ids, sidebar links
   (`article:5`), and the links and images in each node's article text and infobox (43 §3), encode as version 3, write it under a
   new key (`boards/<new map id>/<uuid>.bin`). Node ids and board links (ids inside one board) don't change. Images: copy `growme-images/map/img/<key>` → `FILES/<fileKey(newId)>`.
   (R2 access with an R2 API token you create, read-write on the two buckets only, kept in your shell, never in git.)
6. Write `v2.sql` in parts small enough for D1 (statement size and bound-value limits: big HTML is written in pieces).
7. **Report:** rows per table old vs new, references that pointed at nothing (listed, then set to null), links and images not
   understood (listed), board files rewritten, time taken.

## 3 — Checks (each rehearsal)

- Counts equal per table; `PRAGMA foreign_key_check` empty; no `#mapl:…id=<digits>` and no old image domain left in any text.
- Every board file of v2 decodes; a sample of 20 maps opens in the app with the same nodes.
- `wrangler dev` with the imported local v2: sign in as a test copy of a real account (your own), open each kind of object, a
  shared one, a public one in Explore, comments, invitations.
- **Two rehearsals** on fresh exports; the second's timing sets the window (B8).
- Unit tests for the rewriting functions (links, panes, JSON, board refs) with the old formats as fixtures.

## 4 — As built

| Part | Built as | Differs from above |
|---|---|---|
| Template | BackendFormat PR #2 merged into the integration branch from its branch (it is not merged in BackendFormat yet); conflicts resolved as plan 47 §4 says. Three more BackendFormat changes made for this plan, on the same PR: `table()` option **`extra`** (CHECKs and hand-written indexes), **`ref(…, 'cascade', { notNull: false })`** (a reply's parent), and the index planner letting a mixed-order index serve the owner's key (one write less per insert / delete on every object table) | — |
| Schema | `apps/api/src/db/schema.v2.ts`, `drizzle.v2.config.ts`, `npm run db:generate:v2` → `drizzle-v2/0000_baseline.sql` (52 indexes, every Map table `WITHOUT ROWID`). The running Worker still reads `schema.ts` / `map-db` until plan 49 renames it | dates in **milliseconds** (BackendFormat's); `maps.branch_of` text, `''` = not a branch (was 0); `attached_node` stays a number (a node id inside one board); layouts sort by `created_at` (UUIDs have no order); `object_right` and `file` are BackendFormat's tables; **no cleanup triggers**: deleting a shared row deletes its rights and invitations in the same batch (plan 49's routes) |
| Codec | `packages/map-shared/src/board/` (codec, types, stroke, style, fonts…; the app's old paths re-export them). **Version 3**: a node's `ref.id` is text. It reads 1–3 and still **writes 2 by default** until plan 51 makes the app's ids text | the app writes version 3 only from plan 51 on |
| Rewriting | `apps/api/src/migrate-v2/rewrite.ts` (pure, 9 tests on the old formats): panel keys, `#mapl:` links (only the ids change, every other value stays), workspace URLs of the site in "project-url" links, image addresses, rich text (then the server's sanitizer, with the new image base), Info box and autolinker JSON, board files | a link or pane to a row that is gone **keeps its old id** (it showed as missing before and still does); other references to nothing are cleared and listed |
| Script | `npm run migrate:v2 -- plan` → `download.sh`; `npm run migrate:v2 -- build` → `v2/NNN.sql`, `new-files/`, `upload.sh`, `report.md`. Offline: R2 is read and written only by the two shell scripts you run (`--local` for a rehearsal). Long texts are written in 20,000-character pieces (D1's 100 KB statement limit). The build loads its own output into v2's schema and fails on a count mismatch, a broken foreign key or an old image address left | R2 through `wrangler r2 object get/put` in scripts you read first, not an R2 API token in the script |
| Rehearsal | `src/migrate-v2/rehearsal.test.ts`: today's schema with every kind of row, a board file and an image, exported like `wrangler d1 export`, the real script, the result checked row by row (9 tests). Also loaded once into local D1 with wrangler (baseline + parts) and `upload.sh` run against local R2 | the rehearsals on real exports are yours (§3) |

**For later plans:**
- 49: rename `schema.v2.ts` → `schema.ts`, `drizzle-v2` → the `DB` binding's migrations (database `map-db-v2`), delete the rights and
  invitations of a row in the same batch as the row.
- 50: the sanitizer's image base becomes the files address (`filesUrl` + `/`); the build already writes images there.
- 51: `link-href.ts` accepts UUID message ids (a `msg` link holds one after the move); the app's ids become text, then
  `BOARD_VERSION` becomes 3.

**Checks:** API 280 tests, website 850 (one failure that is on `main` too: three Map files in the buttons test), map-shared 189;
typecheck (Worker and Node configs), lint, build.

**Your rehearsal, step by step** (nothing here runs `--remote` for you; each is a command you run):
1. `cd apps/api && npx wrangler d1 export DB --remote --output=migration/old.sql`
2. `npm run migrate:v2 -- plan --out migration`, read `migration/download.sh`, run it.
3. `npm run migrate:v2 -- build --out migration --site https://map.kopotitore.workers.dev --images-url https://images.testingggg.lol --images-folder map`
4. Read `migration/report.md`: counts, the list of what pointed at nothing, the time taken. Send me the report (it has no text of
   anyone's notes, only ids and counts) and I'll go through it.
