# 48 — The new schema with UUIDs, and the data migration

**Goal:** Map's tables are written BF's way (`table()`, UUID ids, `WITHOUT ROWID`, generated indexes) in a **new database**
(`map-db-v2`), and a script turns an export of today's `map-db` into its content: every id, every reference, every link inside
text and every board file rewritten (B1, 43 §3). The script is rehearsed until it is boring. Production is not touched (54 runs it).
**Depends on:** 47. **Blocks:** 49–54. Merges into the integration branch (43 P1).
**Not in this plan:** the resources and routes (49, 50), the switch itself (54).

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
