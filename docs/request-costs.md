# D1 reads and writes per request

Measured by `apps/api/test/request-costs.test.ts` (part of `npm test`, which prints this table)
with the test-only example tables (`apps/api/test/fixtures/`) behind the same middleware, Better
Auth and admin router as the real app. Each number covers the whole request: the session check,
access rules, the query, relations, and background writes. The counts are D1's own
`rows_read` / `rows_written`, the numbers Cloudflare bills. Rate limits, the edge cache and
everything in the browser cost no D1 rows. Your own tables cost the same for the same shape
(number of indexes, relations).

The example tables:
- **notes**: owner's rows; 4 lists (by date, by title, by project, by pinned) + the project link's
  index = 5 indexes; a project (belongs-to) and tags (many-to-many)
- **projects** (2 lists), **tags** (1 list, name unique per user), **audit** (admin only, 1 list)

Test data: this user has 30 notes, 3 projects and 5 tags (each note in a project with 1 tag), and
another user has 20 notes. Because every list has its own index, the numbers stay the same with
far more rows.

| Request | Status | Rows read | Rows written | Queries |
| **Signed-in user** (session from the cookie copy) | | | | |
| GET /api/notes (first page, 20) | 200 | 21 | 0 | 1 |
| GET /api/notes?include=project,tags | 200 | 106 | 0 | 3 |
| GET /api/notes?cursor=… (next page) | 200 | 12 | 0 | 1 |
| GET /api/notes?projectId=… (filter) | 200 | 11 | 0 | 1 |
| GET /api/notes?pinned=false (filter) | 200 | 21 | 0 | 1 |
| GET /api/notes?sort=title | 200 | 21 | 0 | 1 |
| POST /api/notes (title only) | 201 | 1 | 6 | 1 |
| POST /api/notes (+ project, 2 tags) | 201 | 6 | 10 | 4 |
| GET /api/notes/:id | 200 | 1 | 0 | 1 |
| GET /api/notes/:id?include=project,tags | 200 | 1 | 0 | 2 |
| PATCH /api/notes/:id (nothing changed) | 200 | 1 | 0 | 1 |
| PATCH /api/notes/:id (pinned) | 200 | 3 | 2 | 2 |
| PATCH /api/notes/:id (title) | 200 | 3 | 2 | 2 |
| PATCH /api/notes/:id (2 tags added) | 200 | 5 | 4 | 4 |
| DELETE /api/notes/:id (with 2 tag links) | 204 | 10 | 3 | 1 |
| GET /api/notes/:id (not found / not yours) | 404 | 0 | 0 | 1 |
| POST /api/notes (invalid: refused by the rules) | 400 | 0 | 0 | 0 |
| GET /api/projects | 200 | 3 | 0 | 1 |
| GET /api/projects/:id | 200 | 1 | 0 | 1 |
| POST /api/projects | 201 | 1 | 3 | 1 |
| PATCH /api/projects/:id (rename) | 200 | 3 | 2 | 2 |
| DELETE /api/projects/:id (no notes) | 204 | 3 | 1 | 1 |
| GET /api/tags | 200 | 5 | 0 | 1 |
| POST /api/tags | 201 | 1 | 2 | 1 |
| POST /api/tags (duplicate → 409) | 409 | 0 | 0 | 0 |
| GET /api/auth/get-session (every page) | 200 | 0 | 0 | 0 |
| **Signed-in user, cookie copy expired** (every 30 s) | | | | |
| GET /api/notes (first page, 20) | 200 | 23 | 0 | 3 |
| POST /api/notes (title only) | 201 | 3 | 6 | 3 |
| **Not signed in** | | | | |
| GET /api/notes (→ 401) | 401 | 0 | 0 | 0 |
| **Admin** (passkey session; the session and role are always re-read from D1) | | | | |
| GET /api/admin/audit (20) | 200 | 23 | 0 | 3 |
| POST /api/admin/audit | 201 | 3 | 2 | 3 |
| PATCH /api/admin/audit/:id | 200 | 5 | 1 | 4 |
| DELETE /api/admin/audit/:id | 204 | 4 | 1 | 3 |
| GET /api/admin/audit (password session → 403 reauth) | 403 | 2 | 0 | 2 |

## How to read it

- **Rows read** count index rows and table rows SQLite visited. A list page of 20 reads 21: the
  20 rows plus 1 that only says whether there is a next page.
- **Rows written** count the row plus every index it is in. A new note writes 6: the row and its
  5 indexes. Every list a table declares adds one index, which adds a write to every create
  and delete.
  - CRUD tables are `WITHOUT ROWID`, so there is no separate primary-key index to write.
  - A list that starts with the link to a parent of the same user (`ownerFromFilter`) also serves
    that link: one index (and one write) less.
  - A tag link writes 2: the link (in key order) and its `tag_id` index.
- **"Nothing changed" costs 0 writes.** Updates write only the fields and links that changed, and
  only rewrite the indexes those fields are in.
- **The session:**
  - For 30 seconds (`site.session.cookieCacheSeconds`) after it is read, the session comes from a signed cookie copy and costs 0 rows.
    After that, one request reads it from D1 (2 rows) and the copy is renewed.
  - Admin requests always re-read the session and the role from D1 (2 rows), so a removed role or
    a ban takes effect at once.
- **Refused requests are almost free:** 401, invalid input (400) and duplicates (409, caught by
  the unique index) read 0 rows.
- **Not signed in:** the edge cache can also answer public tables (docs/crud.md, Caching) with 0
  rows.

## Uploads (when the FILES bucket is bound)

| Request | D1 read | D1 written | R2 |
|---|---|---|---|
| `POST /api/files` | the user's file count (≤ `site.uploads.maxFilesPerUser`) + the session | 2 (row + its index) | 1 write |
| `GET /api/files/:id` | **0** | 0 | 1 read, 0 when Cloudflare's cache has it |
| `GET /api/files` (your files) | P + 1 | 0 | – |
| `DELETE /api/files/:id` | 3 | 1 | 1 delete |

## Sign-in requests (Better Auth)

With the security log off (the default). Writes count the row and its indexes.

| Request | Rows read | Rows written | What is written |
|---|---|---|---|
| `sign-up/email` | 4–5 | 10 | user 3 + password 3 + session 4 |
| `sign-in/email` | 4–5 | 4 | session 4 |
| `sign-in/email`, wrong password | 2 | 0 | – |
| `sign-out` | 6 | 1 | deletes the session |
| `passkey/verify-registration` (add a passkey) | 14 | 5 | challenge 1 + passkey 4 |
| `passkey/verify-authentication` (passkey sign-in) | 14 | 6 | challenge, counter, session 4 |
| `reset-password` (new password) | ≈21–24 | 5–6 | token, every session, new hash |
| `get-session` (every page) | 0 (2 at most once every 30 s) | 0 | – |

The +1 read on sign-up and sign-in happens only when `ADMIN_EMAILS` isn't empty. With the
security log on (`SECURITY_LOG: true`), every logged event adds 4 writes. With email confirmation
on (`EMAIL_VERIFICATION: true`), sign-up writes 6 (no session yet) and opening the link ≈ 5 (the
email marked confirmed + the session). Refused requests write a line to Workers Logs, never to D1.

## Map's tables (docs/plans/49, 50)

Measured by `apps/api/test/map/request-costs.test.ts` through the real Worker (`src/index.ts`): this user has 30 notes (15 in a
project), 1 project, 2 folders, 1 map and 1 article; another user has 20 notes. What Map's own rules add to BackendFormat's:
- **a new row is placed first** across the five ordered tables: one batch of 5 reads (the first row of each list index)
- **a note in a project** also reads the project (it must be the caller's)
- **a folder moved into a folder** reads up the folder chain (one recursive read, the primary key at each level)
- **a delete** deletes the row's rights and invitations in the same batch (by their indexes)
- **a map's file**: one read for who may, one batch for the save (the bytes are in R2, which D1 doesn't count)
- **legacy ids**: one read per kind asked, by primary keys
- **messages, replies and comments** (plan 50): the article's access is read in the same query as the row (primary keys and the
  caller's right through object_right's unique index); a list is one batch of that read and its page
- **follows, invitations, "shared with me"** (plan 50): one query each, by their own indexes; an Accept is one read and one batch
  (the right and the status). Explore is one query: a part per table, each through its explore index

| Request | Status | Rows read | Rows written | Queries |
|---|---|---|---|---|
| **Signed-in user** (session from the cookie copy) | | | | |
| GET /api/notes (first page, 20) | 200 | 21 | 0 | 1 |
| GET /api/notes?projectId=… (a project page) | 200 | 16 | 0 | 1 |
| GET /api/notes?archived=true (the Trash) | 200 | 0 | 0 | 1 |
| POST /api/notes (placed first: 5 tables) | 201 | 4 | 8 | 6 |
| POST /api/notes (in a project) | 201 | 5 | 8 | 7 |
| GET /api/notes/:id | 200 | 1 | 0 | 1 |
| PATCH /api/notes/:id (text + preview, new version) | 200 | 3 | 1 | 2 |
| PATCH /api/notes/:id (pin) | 200 | 3 | 4 | 2 |
| PATCH /api/notes/:id (nothing changes) | 200 | 1 | 0 | 1 |
| PATCH /api/notes/:id (stale baseVersion → 409) | 409 | 2 | 0 | 2 |
| DELETE /api/notes/:id (+ rights, invitations) | 204 | 4 | 1 | 3 |
| PATCH /api/folders/:id (into a project) | 200 | 4 | 3 | 3 |
| PATCH /api/folders/:id (into a folder: cycle check) | 200 | 7 | 7 | 4 |
| GET /api/maps/:id/file (never saved) | 204 | 1 | 0 | 1 |
| PUT /api/maps/:id/file | 200 | 4 | 1 | 3 |
| GET /api/maps/:id/file | 200 | 1 | 0 | 1 |
| POST /api/legacy-ids (3 kinds) | 200 | 0 | 0 | 3 |
| GET /api/layouts | 200 | 0 | 0 | 1 |
| POST /api/follows | 201 | 1 | 4 | 1 |
| GET /api/follows?direction=followers | 200 | 3 | 0 | 1 |
| GET /api/follows/counts | 200 | 4 | 0 | 1 |
| POST /api/invitations (collaboration) | 201 | 8 | 4 | 3 |
| GET /api/invitations/pending-count | 200 | 1 | 0 | 1 |
| GET /api/invitations?box=inbox | 200 | 5 | 0 | 1 |
| PATCH /api/invitations/:id (accept) | 200 | 12 | 7 | 4 |
| GET /api/shared | 200 | 3 | 0 | 1 |
| GET /api/object-rights/editor-counts | 200 | 3 | 0 | 1 |
| GET /api/object-rights (a row's people) | 200 | 5 | 0 | 2 |
| POST /api/object-rights/apply (public) | 200 | 5 | 2 | 3 |
| POST /api/messages (an editor) | 201 | 3 | 4 | 2 |
| GET /api/messages/:id (+ newest replies) | 200 | 3 | 0 | 2 |
| GET /api/messages?articleId= (Not in the text) | 200 | 3 | 0 | 2 |
| POST /api/message-replies | 201 | 4 | 3 | 2 |
| POST /api/comments (top) | 201 | 2 | 4 | 2 |
| POST /api/comments (a reply) | 201 | 7 | 5 | 3 |
| GET /api/comments?articleId= | 200 | 4 | 0 | 2 |
| GET /api/explore (first page) | 200 | 3 | 0 | 1 |
| GET /api/users/lookup | 404 | 0 | 0 | 1 |

## Page opens (docs/plans/53)

What each main screen asks for when it is loaded in full (a reload or a link from outside; moving inside the app asks for less:
the sidebar's lists and the session stay in memory). Counted by `apps/web/e2e/map.e2e.ts` in a real browser (it prints this
table); the rows read come from the per-request table above and BackendFormat's tables (a list page reads its rows + 1).

| Screen (full load) | Requests | Rows read (about) | What it asks for |
|---|---|---|---|
| Dashboard | 9 | ≤ 57 | session, invitations badge, layouts, the five sidebar lists (10 each), a picture |
| An article (owner) | 12 | ≤ 67 | the same 8 + the article (1), its people (5), its comments (≈ 4), a picture |
| An article (shared, reader) | 12 | ≤ 68 | as the owner's; the article's read also checks the reader's right (+1) |
| A map | 10 | ≤ 58 | the same 8 + the map (1) and its file (1; the bytes are in R2) |
| A note | 9 | ≤ 57 | the same 8 + the note (1) |

- **The session costs 0 rows** on almost every request: Better Auth's cookie copy (`get-session`, 2 rows at most once every 30 s).
- **The five sidebar lists are most of it** (projects, notes, folders, articles, maps: ≤ 11 rows each, by index). They are read
  once per full load; opening another item inside the app reads only that item.
- **Pictures** (`/api/files/…`) read no D1 rows: the address is the R2 key, and the Cache API answers repeats.

**Before (main, the old `backend/`)**: not measured. The old Worker had no cost counter (`measuredD1` came with BackendFormat), and
measuring it now would mean running the old stack on its old database. What is known from its plans (34, 37, 38): it also cached
the session in a cookie (5 minutes), read an item by primary key (1 row; 2 for a shared one), and loaded the same sidebar lists,
so a full load was of the same order. What changed in the move is measured above per request (`request-costs.test.ts`): every
list reads by index and never the table, and an unchanged save writes nothing.

