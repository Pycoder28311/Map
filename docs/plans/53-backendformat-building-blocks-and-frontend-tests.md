# 53 — BF building blocks in Map's look, frontend tests and end-to-end tests

**Goal:** the BF components that arrive with the data layer and auth (`ErrorPage`, `ApiErrorPage`, `RouteError`, `Messages`,
`SafeLink`, `FileUpload`, `crud/CrudError`, `crud/LoadMore`, `crud/ConfirmDelete`) are used where Map had its own or nothing, in
Map's look; Map's `components/ui/resource` stays (B7) and uses them inside. Then the whole app gets a full test pass, including an
end-to-end run of Map's main flows on the local `map-db-v2`.
**Depends on:** 51, 52. **Blocks:** 54. Merges into the integration branch.
**Status:** built on `backendformat-migration` (§3 lists what was done differently from §0–§2, and why). The desktop app is still to be
checked by hand.
**Not in this plan:** replacing Map's resource UI with `CrudForm`/`CrudList`/`CrudTable` (not chosen, B7).

## 0 — Decisions

| # | Default | Why |
|---|---|---|
| P1 | BF components get Map's look through **class props and Map's own button/field components**, not by editing their logic | template updates stay clean (BF README: change shared code only for fixes every site wants) |
| P2 | `ConfirmDelete` replaces Map's delete-for-good confirm; `SafeLink` for every user-written link; `ErrorPage`/`RouteError` for router errors | security and consistency (SafeLink refuses `javascript:` and similar) |
| P3 | End-to-end: one Playwright file, next to BF's `auth.e2e.ts`, for Map's flows | |

## 1 — End-to-end flows (`apps/web/e2e/map.e2e.ts`)

Sign in → make a project, a folder in it, a note in the folder → write an article with a link to the note and an image → share
the article as reader with a second account → the second account sees it in Shared, can comment, can't edit → make a map, draw,
save, branch → Trash a folder and restore it → delete for good → sign out. Plus: an old URL with an integer id redirects.

## 2 — Checks

`npm run check`, `npm run build`, `npm run e2e -w apps/web` (BF's auth run and Map's run), the desktop app by hand. Request costs
of the main screens written in `docs/request-costs.md` (reads per page open, before vs after).

## 3 — As built

**Building blocks, where they went**

| BF component | Used for | How |
|---|---|---|
| `crud/ConfirmDelete` | "Delete for good" in the Trash rows (`TrashModal`) | Map's `Button`/`IconButton`, an `icon` prop; asks in the row |
| `crud/LoadMore` | "Load more" of `ResourceList`, the article's and the map's Notes panels | `toLoadMore()` turns Map's list store (`hasMore`, `loadingMore`, `loadMore`) into its props |
| `crud/CrudError` | the delete dialog (`ResourceDeleteDialog`) | the message by error code (HAS_RELATED_ITEMS, offline…) |
| `ErrorPage` / `ApiErrorPage` | an item that is gone or failed (`ResourceItemGate`, `MapPanel`), every router error | Map's `Card` and buttons; `inline` inside a panel |
| `RouteError` | the router's `errorElement` | `main.tsx` now uses a data router (`createBrowserRouter`, one splat route rendering `AppRoutes`) |
| `SafeLink` (`safeHref`) | every user-written link | applied once in `lib/urls.ts` `openInNewTab`: a `javascript:`-style address opens nothing |
| `FileUpload`'s checks | every picture upload (`lib/api/images.ts`) | `detectFileType` (images only) and `maxFileBytes('image')` before sending |

**Different from §0–§2**
- **No TanStack Query** (plan 51's decision): the components are fed from Map's list store and `lib/api/client.ts`; BF's
  `lib/crud/request.ts` re-exports Map's `ApiError`, so there is one error class.
- **`FileUpload` itself is not used**: Map's pickers (the avatar's camera button, a map's background, the infobox picture) are
  their own widgets; its checks are reused inside `uploadImage` instead.
- **`ConfirmDelete` only in the Trash rows**: the editor's and the Notes panel's delete stays `ResourceDeleteDialog` (a modal),
  which now shows `CrudError`.
- **Frontend DOM tests**: `vitest.dom.config.ts` (jsdom) runs BF's `error-page`, `safe-link`, `app-context`, `admin-status` tests
  and Map's `auth-*` tests. It aliases `react-router-dom` to `react-router`, so the components and the tests share one router.
- **End-to-end**: plain Node scripts with the `playwright` package (BF's way), not the Playwright test runner: `e2e/helpers.ts`
  (local site, local database, sign-up/sign-in), BF's `auth.e2e.ts` adapted, and `map.e2e.ts`. `npm run e2e -w apps/web` runs
  both. How to start the local Worker for them is at the top of `map.e2e.ts` (a fake Resend key, so no email is sent).
  - Sign-up confirms the email first; the scripts confirm the account in the local database.
  - Setting up what has no simple click path (a folder, the note in it, the share invitation, a trashed folder, a legacy id) goes
    through the API with the page's own session; the flows themselves are clicked.
  - `auth.e2e.ts`: Map doesn't mount BF's `/api/admin` yet, so its 403/404 gate checks were dropped (the account page's admin gate
    is still checked), and `/api/public-config` is not a "removed route" (the desktop app reads it).
- **Request costs**: `docs/request-costs.md` "Page opens", counted by `map.e2e.ts`. The "before" (the old `backend/`) was not
  measured: it had no cost counter, and running the old stack again was out of scope; what is known from its plans is written there.

**Bugs the end-to-end run found (fixed)**
- **Every article crashed on open** (since plan 50): `GET /api/object-rights` answers BF's list shape `{ items, nextCursor }`, and
  `listRights` still expected an array (`people.find is not a function` in the collaborators bar). `lib/api/rights.ts` now reads
  `items`.
- **The sign-in pages were 48 px wide**: `AuthLayout` used `max-w-sm`, which in Map's theme is `--spacing-sm` (4 px). Now
  `max-w-[24rem]`, as `Modal` already does; `ErrorPage`'s `max-w-md` became `max-w-[28rem]` the same way.
- **A rate-limited session request signed the user out**: a 429 (or a server/connection error) on `get-session` left no session,
  and `RequireAuth` sent the user to the sign-in page. It now shows the error page (with "Try again") unless the answer was 401.
  Test: `test/auth-require.test.tsx`.

**Checks run**
- `npm run typecheck`, `npm run lint` (warnings only, all from before), `npm run build`: pass.
- `npm test`: all pass except `buttons.test.ts` (TableTools, StyleChips, BigCreateButton: from before this plan). The API's
  Workers tests can time out when every workspace runs at once; they pass when run alone.
- `npm run e2e -w apps/web` against the local Worker: both runs pass, three times in a row.
- Not done: the desktop app by hand.

