# The profile page: sections, likes and usage

The design is in `docs/plans/42-profile-page-sections.md`.

## What it does

- `/profile`: the banner with the picture (camera: change it), the name (**Edit name** opens the name form under the banner) and the email.
  On the banner's bottom edge, the **section bar** (Objects · People · Billing · Account, Secondary buttons): a click scrolls to that
  section; it sticks to the top of the page once the banner has scrolled away; the section in view is marked (`aria-current="location"`).
- Each section is a **lifted panel** (`ProfilePanel`): the article side panels' gray, a darker plate behind it right and down, a gap of the
  page's colour between them; its name on a tab over its top-left corner, in the pixel font.
- **Objects**: Saved, Liked, Comments, Public, Shared. The chosen tab is the panel's title, the four others are buttons under it (2 × 2);
  a click slides that button up into the title and the old title down into its slot (250 ms, none with reduced motion). The objects are
  the Dashboard's cards (`ExploreCard`, no owner line on your own), 3 a page (2 on phones); comments are rows (first words, the article,
  the date; a click opens the article). ‹ Previous / Next › under them: the pages read are kept, so Previous reads nothing. 🔍 at the top
  right opens a search of the tab (Esc or ✕ closes and clears it); **Explore** shows on Saved and Liked.
  - **Saved** stays on this device (`savedStore`, local storage); the server only gives the cards of a page of them
    (`GET /api/objects/batch?keys=article:5,map:7`). A key whose object is gone or no longer readable is left out and forgotten.
  - **Liked**: the server's likes, newest like first, only what you can still read.
  - **Comments**: the comments you wrote, on articles you can still read.
  - **Public**: your public objects (`/api/explore?mine=true`).
  - **Shared**: what other people shared with you (`/api/shared`; read again when you accept an invitation).
- **People**: the same panel without a tab: Followers · Following with their counts at the top left, a search of the names (already open)
  at the top right, 8 people a page, then Find people by email.
- **Billing** (full width): the plan (Free for everyone) and a bar per thing counted, amber over 80 %, red at the limit. Only shown:
  nothing is blocked. **Edit billing plan** opens "Plans are coming soon".
- **Account**: **Change password** shows the password form (Save / Cancel); **Change account** signs out and opens the sign-in page.
  Sign out (red) stays at the bottom of the page.
- **Like** (`LikeButton`): next to Save on an article you read (not yours), and in a map's title bar when it is not yours. ♡ and the count;
  liked, a filled ♥ on the green Primary. Optimistic.

## Where things are

```
packages/shared/src/likes.ts         LIKABLE (= EXPLORABLE), likeInput, likeQuery, LikeState, Like
packages/shared/src/profile.ts       ProfileObject, MyComment, panel keys (parsePanelKey), objectsBatchQuery
packages/shared/src/usage.ts         FREE_PLAN (the limits), Usage, usageLevel
packages/shared/src/explore.ts       searchText (every list's ?q=), exploreFilter.mine
backend/src/db/schema.ts             likes (unique per person and object), comments_user_idx
backend/drizzle/0020_*               the likes table and indexes, and each likable table's likes_cleanup trigger (written by hand)
backend/src/resources/likes/         POST / DELETE / GET /api/likes, GET /api/likes/mine
backend/src/resources/objects/       cards.ts (one table's readable rows as cards: likes and the batch use it), GET /api/objects/batch
backend/src/resources/usage/         GET /api/usage: one read (counts and sums of my rows)
backend/src/resources/comments/      + GET /api/comments/mine
backend/src/resources/shared/        + ?q=
backend/src/lib/search.ts            likePattern / contains: "contains", with % _ \ matched as themselves
app/src/components/ui/ProfilePanel.tsx, app/src/styles/profile.css   the lifted panel, its tab, the section bar's stuck look, the usage bars
app/src/features/profile/            ObjectsSection, PeopleSection, BillingSection, AccountSection, SectionBar, PagerFooter;
                                     pager.ts (Previous / Next over cursor pages), useProfileList.ts (each tab's reads), savedPage.ts,
                                     tabSwap.ts (which tab is where), people.ts
app/src/features/likes/LikeButton.tsx
app/src/lib/api/likes.ts, profile.ts, usage.ts
```

## Changing things

- **The plan's limits**: `FREE_PLAN` in `packages/shared/src/usage.ts` (placeholders until the real numbers are chosen). Counting
  something new: a key there, its label in `USAGE_LABEL`, its count in `backend/src/resources/usage/usage.repo.ts`.
- **The lifted look**: the `--lift-*` values at the top of `.ui-lifted` in `styles/profile.css` (offset, gap, plate colours).
- **Page sizes**: `phone ? 2 : 3` in `ObjectsSection.tsx`; `PEOPLE_PAGE` in `features/profile/people.ts`.
- **A new likable table**: it must be explorable (`LIKABLE = EXPLORABLE`); widen the `likes_type` CHECK (a table rebuild) and add its
  `<table>_likes_cleanup` trigger in a migration, as 0020 does.
- Deleting an object deletes its likes (the triggers, also when an account is deleted with its rows). A like of an object made private
  stays and comes back when it is public again; lists only show what you can read.

## Check

```
cd packages/shared && npx tsc --noEmit && npx vitest run
cd backend && npx tsc --noEmit && npx vitest run
cd app && npx tsc -b && npx vitest run
```

Applying the migration: `npx wrangler d1 migrations apply map-db --local`, then `--remote` (in `backend/`), before deploying.
