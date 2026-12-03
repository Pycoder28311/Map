# 50 — Social routes and files on BackendFormat

**Goal:** everything that isn't one of Map's six object tables moves to BF's style: messages and their replies, comments, rights,
"shared with me", user lookup, follows, invitations, Explore; and **images become BF files** (B6). The old `/api/images` and the
GrowMe bucket binding stop being used.
**Depends on:** 49. **Blocks:** 51. Merges into the integration branch.
**Starting point (from 49):** the old routes and the backend they were built on are in `apps/api/parked/` (not mounted, built or
tested): read each with its tests, rewrite it on database v2, then delete the folder.
**Not in this plan:** the frontend (51).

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
