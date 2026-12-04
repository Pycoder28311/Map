# 50 — Social routes and files on BackendFormat

**Goal:** everything that isn't one of Map's six object tables moves to BF's style: messages and their replies, comments, rights,
"shared with me", user lookup, follows, invitations, Explore; and **images become BF files** (B6). The old `/api/images` and the
GrowMe bucket binding stop being used.
**Depends on:** 49. **Blocks:** 51. Merges into the integration branch.
**Starting point (from 49):** the old routes and the backend they were built on were in `apps/api/parked/` (not mounted, built or
tested): read each with its tests, rewrite it on database v2, then delete the folder.
**Not in this plan:** the frontend (51).
**Status:** built on the integration branch (§4 lists what was done differently from §0–§3, and why). Map's tables, fields and UI
are unchanged; `apps/api/parked/` is deleted.

## 0 — Each route and where it goes

| Today | BF form | Notes |
|---|---|---|
| `/api/messages` (+ `POST /import`) | resource `messages` + route `/messages/import` | editors of the article only |
| `/api/message-replies` | resource `messageReplies` (filter `messageId`) | |
| `/api/comments` | resource `comments` (filters `articleId`, `parentId`) | readers of the article; `COMMENTS` rate limit on create |
| `/api/object-rights` (+ `POST /apply`) | the `object_right` resource from 47 G1 + route `/object-rights/apply` | owner of the row only |
| `/api/shared` | route `/shared` (rows shared with me, newest first) | one index on `object_right (user_id, id)` |
| `/api/users/lookup` | route `/users/lookup` | `USER_LOOKUP` rate limit; answers the same for "no account" and "yourself" |
| `/api/follows` (+ `GET /counts`) | resource `follows` + route `/follows/counts` | `SOCIAL_WRITES` rate limit |
| `/api/invitations` (+ `GET /pending-count`) | resource `invitations` + route `/invitations/pending-count` | `SOCIAL_WRITES`; collaboration payload checked by its zod schema |
| `/api/explore` | route `/explore` (public rows of four tables, newest first) | caching starts `'react'`; `'edge'` later only if measured (open item) |
| `/api/images` (`POST`), `/images/*` dev route | BF `routes/files.ts` (`POST /api/files`, `GET /api/files/:key`), resource `files` | type read from the file's first bytes; `site.uploads` limits |

## 1 — Files (B6)

1. `site.ts` `uploads`: image max size and per-user limit set to Map's current values (checked in `images.routes.ts`).
2. `FILES` bucket: you run `npm run init-site -- --create-bucket` (or create `map-files` in the dashboard). Optional public domain
   for it (`FILES_PUBLIC_URL`); without one, files are served by the Worker at `/api/files/…` with long cache headers.
3. The rich-text sanitizer allows `<img>` only from the files address (replaces `imagesBase`, 45 P6).
4. `downscaleImage` on the client stays; uploads go to `/api/files`.

## 2 — Checks

- Tests ported from `messages.repo.test.ts`, `comments.repo.test.ts`, `rights.repo.test.ts`, `invitations.repo.test.ts`,
  `explore.repo.test.ts` to BF tests: who may read and write each, rate limits, CHECKs (no self-follow, one pending invitation per
  object and person), cleanup when an object is deleted (triggers).
- BF's `files.test.ts` with Map's limits; an image in a note's HTML from another domain is dropped by the sanitizer.
- `check:indexes`, request costs, `npm run check`.

## 3 — Open item

Explore is the one public list read by many: after the switch, measure its reads; if high, make it `'edge'` with purge on change.

## 4 — As built

**Where each route went.** Every route of §0 is back at the same address and answers the same JSON as before, with UUID ids:
- `src/routes/rights.ts` (`/api/object-rights`, `/apply`), `shared.ts`, `users.ts` (`/lookup`), `follows.ts` (`/counts`),
  `invitations.ts` (`/pending-count`), `messages.ts` (`/api/messages`, `/import`, and `/api/message-replies`), `comments.ts`,
  `explore.ts`; what they share is `src/routes/social.ts`.
- Files are BackendFormat's own `routes/files.ts` and `resources/files.ts`, mounted at `/api/files`.

**Routes, not `defineResource` (differs from §0's "resource").** None of these fits BackendFormat's access modes:
- a message, reply or comment is readable because of the *article's* access, not its own owner;
- every answer carries `can` and the author's name and picture (joins on `user`);
- follows and invitations are read by two people (sender and recipient), plus collaborators for someone's lists;
- Explore and "shared with me" read across tables.

Forcing them into `crudRoutes` would have meant a new access mode in BackendFormat used by nobody else. They are written the way
BackendFormat's docs say a site's own routes should be (docs/crud.md, Sharing: "giving and taking rights is the site's own route"):
- `lib/crud/share.ts`'s `accessFrom` decides the article's access (the same rule as the shared tables);
- `lib/crud/pagination.ts`'s keyset cursors page every list over `(created_at, id)`;
- requests check their input with `validate` and zod schemas from `@map/shared`;
- errors are `HttpError`s with Map's codes.

**UUID shapes in `@map/shared/v2`.** The API's schemas and answer types with UUID ids are in
`packages/map-shared/src/v2.ts`; everything else (limits, roles, kinds) is imported from the old files. The app keeps the
number-id types it uses today in `rights.ts`, `messages.ts`, `comments.ts` and the others, so it still builds. Plan 51 moves the
app to `v2.ts`, then deletes the old shapes. This is the same approach plan 49 took for the object tables.

**Lists by date.** With UUIDs, lists that were "newest first by id" are now by `(created_at, id)`, each through the index made for
it in plan 48. A message import gives its rows dates one millisecond apart, so their order is the order of the items.

**"Not in the text" takes at most 300 ids** (was 500): 300 UUIDs keep the address under 12 KB, and Cloudflare refuses addresses
over 16 KB. One article with more than 300 messages in its text would leave the rest out of the request.

**Uploads.** Map's values, in `packages/shared/src/site.ts`:
- images up to 10 MB;
- no PDFs (`documentMaxBytes: 0`);
- no per-person limit (`maxFilesPerUser: 0`, as before).

Two changes are new:
- **GIF images are accepted** (BackendFormat's types). The sanitizer accepts `.gif` addresses too.
- **One file per request** (was up to 10). The app sends one at a time (`lib/api/images.ts`); plan 51 moves it to `/api/files`.

The rich-text sanitizer accepts images only from the files address (the public config's `filesUrl`; with no `FILES` bucket, none).

**Removed.** These are gone from the Worker, `wrangler.jsonc` and the tests:
- the `BUCKET` binding (GrowMe's shared images bucket);
- the `IMAGES_URL` and `IMAGES_FOLDER` variables;
- the local `/images/*` route;
- `lib/image-type.ts`.

Deleting an account now deletes its files' bytes (BackendFormat's `deleteUserFiles`, waiting since plan 46 A7).

**BackendFormat additions** (pushed to its PR, merged into Map the usual way):
- A file kind whose largest size is 0 is not accepted, so a site can take images only. The 415 message then names images only.
- The upload tests follow `site.uploads`: cases for documents or a per-person limit are skipped when the site has none, and a PDF
  is checked to be refused instead.
- `measuredD1` (the cost-measuring D1 wrapper used by tests and `CRUD_STATS`) kept only one of two joined columns with the same
  name, so measured requests could see shifted values. It now reads rows with `raw()`.

**Tests** (Workers runtime, `apps/api/test/map`):
- `social.test.ts`: rights, "shared with me", lookup, follows, invitations.
- `articles-talk.test.ts`: messages, replies, comments, the COMMENTS rate limit.
- `explore-and-images.test.ts`: Explore, and an image from another domain dropped by the sanitizer.

They carry over the cases of the old `*.repo.test.ts` files. BackendFormat's `test/files.test.ts` now runs in Map with Map's
limits, and `request-costs.test.ts` measures every new route (docs/request-costs.md).

**For you (before the switch-over, plan 54):**
- Create the `map-files` R2 bucket (`npx wrangler r2 bucket create map-files`, or in the dashboard).
- Optionally give it a public domain and set `FILES_PUBLIC_URL`. Without one, files are served by the Worker at `/api/files/…`.
- The image copy itself is plan 48's migration script.
