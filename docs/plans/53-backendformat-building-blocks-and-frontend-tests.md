# 53 — BF building blocks in Map's look, frontend tests and end-to-end tests

**Goal:** the BF components that arrive with the data layer and auth (`ErrorPage`, `ApiErrorPage`, `RouteError`, `Messages`,
`SafeLink`, `FileUpload`, `crud/CrudError`, `crud/LoadMore`, `crud/ConfirmDelete`) are used where Map had its own or nothing, in
Map's look; Map's `components/ui/resource` stays (B7) and uses them inside. Then the whole app gets a full test pass, including an
end-to-end run of Map's main flows on the local `map-db-v2`.
**Depends on:** 51, 52. **Blocks:** 54. Merges into the integration branch.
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
