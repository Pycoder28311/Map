# D1 reads and writes per request

Measured by `apps/api/test/request-costs.test.ts` (part of `npm test`, which prints this table)
through the **real app**. Each number covers the whole request: the session check, access rules,
the query, relations, and background writes such as the admin audit log. The counts are D1's own
`rows_read` / `rows_written`, the numbers Cloudflare bills. Rate limits, the edge cache and
everything in the browser cost no D1 rows.

Test data: this user has 30 notes, 3 projects and 5 tags (each note in a project with 1–2 tags),
and another user has 20 notes. Because every list has its own index, the numbers stay the same
with far more rows.

| Request | Status | Rows read | Rows written | Queries |
|---|---|---|---|---|
| **Signed-in user** (session from the 60 s cookie copy) | | | | |
| GET /api/demo-notes (first page, 20) | 200 | 21 | 0 | 1 |
| GET /api/demo-notes?include=project,tags | 200 | 107 | 0 | 3 |
| GET /api/demo-notes?cursor=… (next page) | 200 | 12 | 0 | 1 |
| GET /api/demo-notes?projectId=… (filter) | 200 | 11 | 0 | 1 |
| GET /api/demo-notes?done=false (filter) | 200 | 21 | 0 | 1 |
| GET /api/demo-notes?sort=title | 200 | 21 | 0 | 1 |
| POST /api/demo-notes (title only) | 201 | 1 | 5 | 1 |
| POST /api/demo-notes (+ project, 2 tags, link) | 201 | 6 | 9 | 4 |
| GET /api/demo-notes/:id | 200 | 1 | 0 | 1 |
| GET /api/demo-notes/:id?include=project,tags | 200 | 1 | 0 | 2 |
| PATCH /api/demo-notes/:id (nothing changed) | 200 | 1 | 0 | 1 |
| PATCH /api/demo-notes/:id (done) | 200 | 3 | 2 | 2 |
| PATCH /api/demo-notes/:id (title) | 200 | 3 | 2 | 2 |
| PATCH /api/demo-notes/:id (2 tags added) | 200 | 5 | 4 | 4 |
| DELETE /api/demo-notes/:id (with 2 tag links) | 204 | 10 | 3 | 1 |
| GET /api/demo-notes/:id (not found / not yours) | 404 | 0 | 0 | 1 |
| POST /api/demo-notes (invalid: refused by the rules) | 400 | 0 | 0 | 0 |
| GET /api/demo-projects | 200 | 3 | 0 | 1 |
| GET /api/demo-projects/:id | 200 | 1 | 0 | 1 |
| GET /api/demo-projects/:id/notes (children) | 200 | 13 | 0 | 2 |
| POST /api/demo-projects | 201 | 1 | 3 | 1 |
| PATCH /api/demo-projects/:id (rename) | 200 | 3 | 2 | 2 |
| DELETE /api/demo-projects/:id (no notes) | 204 | 3 | 1 | 1 |
| GET /api/demo-tags | 200 | 5 | 0 | 1 |
| POST /api/demo-tags | 201 | 1 | 2 | 1 |
| POST /api/demo-tags (duplicate → 409) | 409 | 0 | 0 | 0 |
| GET /api/me | 200 | 0 | 0 | 0 |
| **Signed-in user, cookie copy expired** (every 60 s) | | | | |
| GET /api/demo-notes (first page, 20) | 200 | 23 | 0 | 3 |
| POST /api/demo-notes (title only) | 201 | 3 | 5 | 3 |
| **Not signed in** | | | | |
| GET /api/demo-notes (→ 401) | 401 | 0 | 0 | 0 |
| **Admin** (passkey session; the session and role are always re-read from D1) | | | | |
| GET /api/admin/demo-announcements (20) | 200 | 23 | 0 | 3 |
| POST /api/admin/demo-announcements (+ audit row) | 201 | 3 | 6 | 4 |
| GET /api/admin/demo-announcements/:id | 200 | 3 | 0 | 3 |
| PATCH /api/admin/demo-announcements/:id (+ audit row) | 200 | 5 | 5 | 5 |
| DELETE /api/admin/demo-announcements/:id (+ audit row) | 204 | 4 | 5 | 4 |
| GET /api/admin/audit-log (20) | 200 | 44 | 0 | 3 |
| GET /api/admin/demo-announcements (password session → 403) | 403 | 2 | 0 | 2 |

## How to read it

- **Rows read** count index rows and table rows SQLite visited. A list page of 20 reads 21: the
  20 rows plus 1 that only says whether there is a next page.
- **Rows written** count the row plus every index it is in. A new note writes 5: the row and its
  4 list indexes. Every list a table declares adds one index, which adds a write to every create
  and delete.
  - CRUD tables are `WITHOUT ROWID`, so there is no separate primary-key index to write.
  - The project list's index also serves the project link (`ownerFromFilter`), so no extra
    foreign-key index either.
  - A tag link writes 2: the link (in key order) and its `tag_id` index.
- **"Nothing changed" costs 0 writes.** Updates write only the fields and links that changed, and
  only rewrite the indexes those fields are in.
- **The session:**
  - For 60 seconds after it is read, the session comes from a signed cookie copy and costs 0 rows.
    After that, one request reads it from D1 (2 rows) and the copy is renewed.
  - Admin requests always re-read the session and the role from D1 (2 rows), so a removed role or
    a ban takes effect at once.
  - Admin writes add the audit row (2–3 writes).
- **Refused requests are almost free:** 401, invalid input (400) and duplicates (409, caught by
  the unique index) read 0 rows.
- **Not signed in:** the edge cache can also answer public tables (docs/crud.md, Caching) with 0
  rows. The demo tables are private, so they never use it.

## Fewer writes: WITHOUT ROWID and the merged project index (migration 0006)

| Request | Writes before | Writes now |
|---|---|---|
| Create note | 7 | **5** |
| Create note + project + 2 tags | 13 | **9** |
| Add 2 tags to a note | 6 | **4** |
| Create project / tag | 4 / 3 | **3 / 2** |
| Create announcement (+ audit row) | 7 | **6** |

Reads are unchanged, except deleting a note with tags: 8 → 10 rows. The table rows are now
stored inside the primary key, so the cascade to the links reads a little differently.

## Two fixes found by measuring (apps/api/src/lib/crud)

| Fix | Before | After |
|---|---|---|
| **Next page** (`pagination.ts`): the cursor is now a row-value comparison `(sort, id) < (?, ?)`, so SQLite seeks straight to the position. The old `sort < ? OR (sort = ? AND id < ?)` made it read every row before the cursor, so page N cost about N pages | page 2 of 10: 31 rows | 12 rows, whatever page |
| **Many-to-many `?include=`** (`relations.ts`): `CROSS JOIN` makes SQLite start from the page's rows in the junction. Without table statistics it started from the tags and read every link of every tag | 20 notes + tags: 125 rows (growing with all links) | 79 rows (≈ 4 per note on the page) |

With nothing linked, the include now reads 1 index row per note on the page, where the old order
happened to read 0. That is bounded, unlike the old cost.
