# 42 — Profile page: sections, likes and usage

**Goal:** below the profile's picture and name, the page becomes a set of sections in one look (the sketch): an **objects** section
(Saved, Liked, Comments, Public, Shared), a **people** section (Followers, Following), a full-width **billing** section with the plan's
real usage, and an **account** section (change password, change account). A row of buttons on the banner's bottom edge scrolls to each
section and stays at the top of the page while scrolling.
**Depends on:** 40 (follows, collaborators: `/api/follows`, `/api/shared`), 41 (public objects, Explore, `ExploreCard`), 37 (comments),
32 (Save, `features/articles/save/savedStore.ts`).
**Not in this plan:** payments (Stripe or other), real plans and limits enforced on the server, likes counts shown on Explore cards,
notifications for likes.

## 0 — What exists already

| Part | Where | State |
|---|---|---|
| The profile page: banner, picture (change it), name and email | `pages/Profile/ProfilePage.tsx`, `features/profile/*` | stays as it is above the new sections |
| Name and password forms | `features/profile/NameForm.tsx`, `PasswordForm.tsx` | reused (Name stays near the top; Password moves into the account section) |
| Saved | `features/articles/save/savedStore.ts`: panel keys (`article:5`) in **local storage**, newest first | **stays local** (decision S1) |
| Likes | — | **new**: a server table (§2) |
| Comments | `comments` table, articles only, `/api/comments?articleId=` | needs "mine" (§3) |
| Public | `visibility = 'public'` on articles, maps, projects, folders; `/api/explore` | needs "mine" (§3) |
| Shared with me | `/api/shared` (40) | as it is |
| Followers / following | `/api/follows?direction=`, `features/follows/PeopleCard.tsx` | reused, restyled (§5.3) |
| Billing, usage | — | **new**: `/api/usage` (§3), a Free plan's limits in the shared config |
| The Dashboard cards (book, map frame, wooden folder) without the owner's menu | `features/explore/ExploreCard.tsx` | reused for the objects section |

## 1 — Decisions

### Asked and answered

| # | Decision |
|---|---|
| S1 | **Saved stays in the browser** (as now). **Likes are on the server** (a new table) |
| S2 | **Comments** tab = the comments **I wrote**, each with the article it is on; a click opens it there |
| S3 | **Shared** tab = objects **shared with me** (I am a collaborator) |
| S4 | **Billing** = the **Free plan** and the **real usage** counted from the database; "Edit billing plan" opens a "Plans are coming soon" modal. No payment provider |

### Defaults chosen in this plan (override any of them)

| # | Default | Why |
|---|---|---|
| P1 | The section look ("departed"): a gray panel (the article page's side panels' gray, `--surface` of the dark theme, not the brown text box), and behind it a **second, darker plate** offset a few pixels **right and down**, with a **gap** between them, so the panel looks lifted off the page | "departed than the rest with a gap in the right and bottom edge" |
| P2 | The **title element** is a tab on the panel's top-left corner, half above its top edge (like the folder card's tab), in the pixel font | the sketch's "Saved" box |
| P3 | The four other choices are **2 × 2 buttons under the panel** (the sketch); a click: that button **slides up into the tab's place** and becomes the title, and the old title **slides down into the button's place** (the same slot), 250 ms, no slide with reduced motion | "slide to the place of the title and replace it" |
| P4 | The objects show as the Dashboard's own cards (book, map frame, wooden folder; `ExploreCard`'s faces, no ⋯), **3 per page**, with **‹ Previous / Next ›** under them | the sketch's three cards; "next and previous" |
| P5 | Comments show as rows, not cards: the comment's first line, the article's title, the date | a comment has no card look |
| P6 | **Search** in the objects panel: a 🔍 icon at the top right; a click opens a field there (it grows to the left); it filters the current tab by title (server side, `q`), Esc or ✕ closes it and clears it | |
| P7 | **Explore** (underline button, top right, beside 🔍) shows only on **Saved** and **Liked**: it opens `/explore` | |
| P8 | The **people** panel: the same look **without** the title tab; **Followers · Following** as tabs at its top left (the current one chosen), a search field **already open** at its top right, people as rows (picture, name, Follow / Following), 8 per page with Previous / Next | |
| P9 | "Next and previous on these three sections": the objects panel, Followers and Following each page on their own | |
| P10 | The **section bar**: buttons **Objects · People · Billing · Account** on the banner's bottom border (half over it), in the Secondary button style; `position: sticky; top: 0` under the navbar, so it stays at the top once the banner has scrolled away; the section in view is marked (`aria-current`) | |
| P11 | **Billing** full width: the plan's name (Free) and a usage bar per thing counted (§3); a bar turns amber over 80 %, red at 100 %; **Edit billing plan** (Primary green) centred at the bottom | |
| P12 | **Account**: **Change password** (Primary gray) shows, under it, the current password, the new one and its repeat, and Save / Cancel (the existing `PasswordForm`); **Change account** (Primary gray) signs out and opens the sign-in page with the email field empty, ready for another account | "change account" (see open item 1) |
| P13 | **Like** button: next to Save on the article page (a reader's actions) and in a map's visitor bar; likable = articles, maps, projects, folders (`EXPLORABLE`), only what the user may read; you can like your own | |
| P14 | Phones: the panels one under another, full width; the cards 2 per page; the section bar scrolls sideways | |

## 2 — Database

**One migration, `0020_likes_and_my_comments.sql` (generated, read, not applied).**

```sql
CREATE TABLE `likes` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `user_id` text NOT NULL REFERENCES `user`(`id`) ON DELETE cascade,
  `object_type` text NOT NULL,          -- 'articles' | 'maps' | 'projects' | 'folders'
  `object_id` integer NOT NULL,
  `created_at` integer NOT NULL
);
CREATE UNIQUE INDEX `likes_user_object_uq` ON `likes` (`user_id`, `object_type`, `object_id`);
CREATE INDEX `likes_user_idx` ON `likes` (`user_id`, `created_at`, `id`);       -- my likes, newest first
CREATE INDEX `likes_object_idx` ON `likes` (`object_type`, `object_id`);         -- an object's count, cleanup
CREATE INDEX `comments_user_idx` ON `comments` (`user_id`, `id`);                -- my comments, newest first
```

- A like has no foreign key to its object (four tables): an object's likes are deleted with it (`ownedRepo`'s delete), and a list skips
  rows whose object is gone or no longer readable.
- Tests in `src/db/migrations.test.ts`: the unique pair, the indexes used (`EXPLAIN QUERY PLAN`).

## 3 — Shared contract and backend

| Request | Answer | Notes |
|---|---|---|
| `POST /api/likes` `{ objectType, objectId }` | `201 { id, likedAt }` (`200` if already liked) | only if the caller may read it (`accessFrom`); rate limited like follows |
| `DELETE /api/likes?objectType=&objectId=` | `204` | |
| `GET /api/likes?objectType=&objectId=` | `{ liked, count }` | for the Like button |
| `GET /api/likes/mine?limit=&cursor=&q=` | `{ items: ProfileObject[], nextCursor }` | the objects I liked, newest like first, still readable |
| `GET /api/comments/mine?limit=&cursor=&q=` | `{ items: MyComment[], nextCursor }` | `MyComment = { id, articleId, articleTitle, excerpt, createdAt }` |
| `GET /api/explore?mine=true&q=&type=` | as Explore | my public objects (Public tab) |
| `GET /api/shared?q=` | as now, + `q` | Shared tab |
| `GET /api/usage` | `{ plan: 'free', items: [{ key, label, used, limit }] }` | one read: `COUNT(*)` per table of mine + `SUM(file_size)` of my maps + `SUM(size)` of my images |
| `GET /api/objects/batch?keys=article:5,map:7` | `ProfileObject[]` | the Saved tab's cards (keys from local storage), only readable ones, one read per type |

- `packages/shared`: `likes.ts` (`likeInput`, `LikeState`), `profile.ts` (`ProfileObject` = the Explore item's fields, `MyComment`),
  `usage.ts` (`FREE_PLAN = { articles: 200, maps: 20, notes: 500, storageMb: 100 }` — numbers to confirm, open item 2), `UsageItem`.
- `q` everywhere: trimmed, at most 100 characters, `%` and `_` matched as themselves (as Explore).
- Tests: `likes.repo.test.ts` (like twice = one row; unlike; can't like what you can't read; my list skips deleted and made-private
  objects), `comments.repo.test.ts` (mine, newest first, paging), `usage.repo.test.ts`, `explore.repo.test.ts` (`mine`).

## 4 — Frontend: API and state

- `lib/api/likes.ts`, `lib/api/usage.ts`, `lib/api/profile.ts` (my comments, the batch of saved objects).
- `features/likes/LikeButton.tsx` (♡ / ♥ and the count; optimistic; Underline when not liked, Primary green when liked, like Save).
- `features/profile/useProfileList.ts`: one hook for every tab: `{ tab, q, page }` → items, Previous / Next (cursor pages kept so
  Previous needs no read). Saved reads the keys from `savedStore`, pages them locally, then fetches the page's objects in one batch.

## 5 — Frontend: the page

```
 ┌──────────────────────── banner ─────────────────────────┐
 │  (●) Aldric Vane                                         │
 └──[ Objects ][ People ][ Billing ][ Account ]────────────┘   ← the section bar, sticky at the top

  ┌Saved┐                                   [Explore] 🔍
  ┌─────────────────────────────────────────────────┐
  │  ┌────┐     ┌────┐     ┌────┐                    │▒
  │  │card│     │card│     │card│                    │▒   ← P1: the darker plate, right and down,
  │  └────┘     └────┘     └────┘                    │▒      a gap between
  │            ‹ Previous   1 / 4   Next ›           │▒
  └─────────────────────────────────────────────────┘▒
    ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒
  [   Liked   ] [ Comments ]
  [  Public   ] [  Shared  ]

  ┌─────────────────────────────────────────────────┐
  │ [Followers 4] Following 3        [🔍 Search…  ] │▒
  │ (●) Sofia Andreou               [Following]     │▒
  │ (●) Maria Dimou                 [Follow back]   │▒
  │            ‹ Previous   1 / 2   Next ›          │▒
  └─────────────────────────────────────────────────┘▒

  ┌──────────────────────── Billing (full width) ─────────────────────────┐
  │ Free plan                                                             │
  │ Articles  ████████░░░░░░  48 / 200    Maps  ███░░░░  6 / 20           │
  │ Notes     ██░░░░░░░░░░░░  51 / 500    Storage ██░░░  18 / 100 MB      │
  │                      [ Edit billing plan ]                            │
  └───────────────────────────────────────────────────────────────────────┘

  ┌──────────────────────── Account ──────────────────────────────────────┐
  │ [ Change password ]   [ Change account ]                              │
  │   (open: current · new · repeat · [Save] [Cancel])                    │
  └───────────────────────────────────────────────────────────────────────┘
```

### 5.1 The panel look (`components/ui/ProfilePanel.tsx` + `styles/profile.css`)
- `.ui-lifted`: the gray panel (P1) and its plate (`::after`, `translate(6px, 6px)`, a 3px gap: an outline of the page's colour between
  them). One class, used by the four sections.
- `ProfilePanel` props: `title?` (the tab, P2), `actions?` (top right), `children`, `footer?` (Previous / Next).

### 5.2 The objects section (`features/profile/ObjectsSection.tsx`)
- Tabs: `saved | liked | comments | public | shared`; the chosen one is the title tab, the four others the 2 × 2 buttons (Primary gray).
- The swap (P3): FLIP — measure the tab and the clicked button, swap their labels, animate each from the other's place (the same
  technique as the folder card's tiles); `prefers-reduced-motion`: no movement.
- Top right: Explore (Underline, P7, Saved and Liked only), 🔍 (P6).
- Cards: `ExploreCard` without the creator line for my own objects; empty states per tab ("Nothing saved yet — find something on
  Explore", "You have not commented yet", …).

### 5.3 The people section (`features/profile/PeopleSection.tsx`)
- Replaces `PeopleCard` on this page (`PeopleCard` stays for its other uses, or is removed if unused).
- Tabs Followers / Following with their counts; the search field open; rows as now; Previous / Next (P8).

### 5.4 Billing (`features/profile/BillingSection.tsx`)
- `GET /api/usage` when shown; the bars (P11); "Edit billing plan" → `Modal` "Plans are coming soon".

### 5.5 Account (`features/profile/AccountSection.tsx`)
- Change password (reveals `PasswordForm`), Change account (P12). Sign out stays at the page's bottom as now (red).

### 5.6 The section bar (`features/profile/SectionBar.tsx`)
- `IntersectionObserver` on the four sections for the current one; a click scrolls to it (`scrollIntoView`, smooth unless reduced
  motion), with the bar's height as `scroll-margin-top`.

## 6 — Edge cases

| Case | What happens |
|---|---|
| A saved object was deleted or made private | it is left out of the Saved page (the batch returns only readable ones), and its key is dropped from local storage |
| A liked object was deleted | its likes are deleted with it |
| A liked object was made private | it disappears from Liked (not readable), the like row stays (it comes back if made public again) |
| Usage over the Free limits | only shown (red bar); nothing is blocked (no enforcement in this plan) |
| Change account with unsaved edits elsewhere | the same as Sign out today |
| Search with no match | "Nothing matches “…”" in that tab |

## 7 — Tests and checks

- `packages/shared`: likes, usage, profile schemas.
- `backend`: the repo tests in §3; the migration test.
- `app`: `useProfileList` (tabs, search, paging, Previous without a read), the tab swap's order, `buttons.test.ts` green (no raw
  `<button>`; the tabs are Buttons).
- Browser: desktop and phone; the sticky bar; each tab; the swap animation; search; Previous / Next; billing bars; change password.

## 8 — What the user runs (after review)

```
cd backend
npx drizzle-kit generate            # 0020 (read it: one new table, three indexes)
npx wrangler d1 migrations apply map-db --local
npx wrangler d1 migrations apply map-db --remote
npm run deploy
```

## Task list

| # | Task | Files |
|---|---|---|
| 1 | Shared: likes, profile, usage, `FREE_PLAN` + tests | `packages/shared/src/likes.ts`, `profile.ts`, `usage.ts`, `index.ts` |
| 2 | Schema + migration 0020 + test | `backend/src/db/schema.ts`, `backend/drizzle/0020_*`, `src/db/migrations.test.ts` |
| 3 | Likes routes + repo + tests; delete likes with their object | `backend/src/resources/likes/*`, `lib/ownedRepo.ts` |
| 4 | My comments, Explore `mine`, Shared `q`, objects batch, usage + tests | `resources/comments`, `explore`, `shared`, `objects`, `usage` |
| 5 | API clients, `LikeButton` (article page, map visitor bar) | `app/src/lib/api/*`, `app/src/features/likes/*` |
| 6 | Panel look and `ProfilePanel` | `app/src/components/ui/ProfilePanel.tsx`, `app/src/styles/profile.css` |
| 7 | Objects section (tabs, swap, search, Explore, cards, paging) | `app/src/features/profile/ObjectsSection.tsx`, `useProfileList.ts` |
| 8 | People section | `app/src/features/profile/PeopleSection.tsx` |
| 9 | Billing and Account sections | `app/src/features/profile/BillingSection.tsx`, `AccountSection.tsx` |
| 10 | Section bar (sticky) and the page's new order | `app/src/features/profile/SectionBar.tsx`, `pages/Profile/ProfilePage.tsx` |
| 11 | Docs and all checks; screenshots desktop and phone | `instructions/profile.md` |

## Open items

1. **"Change account"** is planned as *switch to another account* (sign out, sign in as someone else). If it means *change my email*,
   say so: that needs better-auth's change-email flow (a confirmation email).
2. The Free plan's numbers in `FREE_PLAN` (200 articles, 20 maps, 500 notes, 100 MB) are placeholders: give the real ones.
3. P1–P14 are defaults: say which to change (especially P1, the lifted look, and P10, the section bar's buttons).
