# Plan: finishing the CRUD frontend (no styling)

Status: **built** (all phases). How to use it: [crud-frontend.md](crud-frontend.md). D1 cost of
every request: [request-costs.md](request-costs.md).

Differences from this plan, found while building:
- **Drafts at sign-out:** the plan said every draft goes at sign-out. A session that ended (the
  case drafts exist for) looks exactly like a sign-out to the site, so at sign-out every draft
  goes **except** one saved by a refused save ("kept"). It is still bound to the user's id, gone
  with the tab, and gone after 24 hours. Another user signing in removes all of them.
- **`safeUrlSchema`** trims the address but doesn't rewrite it (e.g. no added "/"), so an edit
  form doesn't see a change the user didn't make.
- **Tests:** the test helper now uses a data router like the site (`useBlocker` needs one).
- **Found by measuring (docs/request-costs.md) and fixed** in the CRUD system: a later page read
  every row before the cursor (now a row-value comparison), and many-to-many includes read every
  link of every target (now `CROSS JOIN`).
Follows [crud-frontend-plan.md](crud-frontend-plan.md) (built) and closes what it left open:

1. **Keep typed form values** when the session runs out mid-form (sign in again, or passkey again).
2. **Safe links from data**: one rule for URLs, on the API and in the browser.
3. **Merge to `main`** once both pass every check (asked first).

Styling stays out of scope: plain HTML like every other page.

---

## 0. Ground rules (same as before)

- **The auth system is not changed.** No edits to:
  - sign-in, sign-up, passkeys, sessions, the account page;
  - `apps/api/src/auth/*`, `middleware/auth.ts`;
  - `lib/auth-client.ts`, `lib/passkeys.ts`, `lib/use-action.ts`;
  - `routes/auth/*`, `RequireAuth.tsx`, `RequireAdmin.tsx`.

  New code may only **read** `useSession()` (for the user id).
- **Browser code protects nothing.** Drafts are a convenience; the URL rule is enforced by the API.
- **Local database only** while building. The new migration reaches the real database only
  through the deploy after the merge.
- No new runtime dependencies.
- Every phase ends with typecheck, lint, build and all tests passing.

---

## 1. Keep typed form values: drafts

### What happens now

| Moment | Result |
|---|---|
| Save → 401 (session ended) | `useCrudErrorHandler` sends the user to sign-in: the form unmounts, the text is lost |
| Save → 403 `ADMIN_REAUTH_REQUIRED` | `RequireAdmin` replaces the page with its passkey prompt: the text is lost |
| Click a link / Back with unsaved changes | the text is lost without a warning |

### What changes

**`useCrudForm(schema, { draftKey, … })`** (opt-in): while the form has unsaved changes, its values
are saved in `sessionStorage`. When the same form opens again, the values come back.

| Rule | How |
|---|---|
| Saved when | `dirty` and not busy, at most every 500 ms (debounced), and once more just before a 401 / `ADMIN_REAUTH_REQUIRED` is handled |
| Key | `crud-draft:<userId>:<draftKey>`. The user id comes from `useSession()` (read only) |
| Restored when | the form mounts and a draft exists for **this user** and **this form** |
| Edit forms | the draft stores a fingerprint of `original`. It is restored only if the row still has the same values; otherwise it is dropped (old text never overwrites a newer change) |
| Shown | "Your unsaved changes were restored." with a **Discard** button (`role="status"`) |
| Removed | after a successful save, on Cancel / `reset()`, on Discard, when it is older than 24 hours, and for every user at sign-out or user change (next row) |
| User change | `clearPrivateCache()` (lib/query.ts, called by `ClearCacheOnUserChange`) also removes every `crud-draft:*` key |
| Tab closed | `sessionStorage` is gone (per tab, never sent to the server, never shared between tabs) |
| Storage blocked or full | every read and write in try/catch: the form works normally without drafts |
| Size | a draft over 50 KB is not saved |

**Not for secrets.** A form with a password field must not use `draftKey`.
`useCrudForm` refuses (throws at startup) a `draftKey` when the schema has a field named like
`password`, `secret`, `token` or `key`, the same pattern the audit log hides. Auth forms don't use
`useCrudForm` at all.

**Warning before leaving: `useLeaveWarning(dirty)`** (opt-in, `warnOnLeave: true` on `useCrudForm`):
- inside the site: React Router's `useBlocker` asks "You have unsaved changes. Leave this page?"
  (Leave / Stay), shown by a small `<LeaveWarning>` component that `<CrudForm>` renders;
- closing the tab or reloading: the browser's own `beforeunload` prompt;
- not while saving, not after a successful save, and not when a 401 sends the user to sign-in
  (the draft is kept instead).

### Files

```
apps/web/src/lib/crud/draft.ts        readDraft, writeDraft, removeDraft, clearAllDrafts, fingerprint
apps/web/src/lib/crud/leave.ts        useLeaveWarning(dirty)
apps/web/src/lib/crud/form.ts         draftKey / warnOnLeave options, restored + discardDraft()
apps/web/src/components/crud/CrudForm.tsx   restored notice + Discard; <LeaveWarning>
apps/web/src/lib/query.ts             clearPrivateCache() also calls clearAllDrafts()
```

### Used in the demo

`draftKey` + `warnOnLeave` on:
- new note and edit note: `demo-note-new`, `demo-note-edit:<id>`;
- new and edit announcement: `demo-announcement-new`, `demo-announcement-edit:<id>`.

Small inline forms (new tag, rename) stay without drafts, to show that drafts are opt-in.

---

## 2. Safe links from data

### The rule

**Only `https://` and `http://` addresses**, at most 2000 characters, with a real host. Anything
else is refused when saving and is never a link when shown. That covers:
- `javascript:`, `data:`, `vbscript:`, `file:`;
- addresses with no scheme, such as `//evil.example`;
- addresses with a user name or password in them, such as `https://user:pass@host`.

### Where it is enforced

| Place | What | File |
|---|---|---|
| Shared rule | `safeUrlSchema` (zod): trims, checks the rule, returns the normalized URL | `packages/shared/src/url.ts` |
| API (security) | any table field using `safeUrlSchema` refuses a bad address with 400 `VALIDATION_ERROR` | the table's shared schema |
| Forms | the same schema, so the error appears under the field before sending | through `useCrudForm` |
| Showing | `safeHref(url)` → `{ kind: 'internal', path }` (this site), `{ kind: 'external', href }` (http/https), or `null` (anything else) | `apps/web/src/lib/safe-url.ts` |
| Component | `<SafeLink href={…}>`: internal → router `Link`; external → `<a target="_blank" rel="noopener noreferrer nofollow">`; `null` → the text only, no link | `apps/web/src/components/SafeLink.tsx` |

**Showing is checked again** even though the API checked when saving: old rows, other writers, or
a rule that changes later must still never become a dangerous link. `formatCell` and
`<CrudTable>` keep showing values as text. A column shows a link only when it says so with
`render: (row) => <SafeLink href={row.url} />`.

### Used in the demo

- New nullable column `demo_note.url` (migration `0005_demo_note_url.sql`, adds one column; the
  table has no list on it, so no new index).
- `createDemoNoteSchema` gets `url: safeUrlSchema.nullable().optional()`.
- The note form gets a "Link" field. The note page and list show it with `<SafeLink>`.

---

## 3. Tests

**apps/web (Vitest):**

| Area | Checks |
|---|---|
| drafts | saved after typing (debounced); restored on remount with the notice; Discard removes it; removed after save / Cancel; another user's draft is ignored; an edit draft is dropped when `original` changed; older than 24 h dropped; over 50 KB not saved; storage that throws (blocked) → the form still works; `clearPrivateCache()` removes all drafts; a password-like field + `draftKey` → error at startup |
| 401 / reauth | a 401 while saving keeps the draft; after "signing in" (remount) the values are back |
| leave warning | an in-site link with unsaved changes asks; Stay keeps the page; Leave goes; no question after a save; `beforeunload` is set only while dirty |
| URLs | `safeUrlSchema` accepts https/http and refuses `javascript:`, `data:`, `//host`, user:pass, too long; `safeHref` gives internal / external / null; `<SafeLink>` renders a router link, a `noopener` external link, or plain text, and never an `href="javascript:…"` |

Tests that use `useBlocker` run inside a data router (`createMemoryRouter`); the test helper gets
a `dataRouter` option for that.

**apps/api (Vitest):** demo notes refuse a `javascript:` / `data:` URL (400) and accept `https://`;
the migration adds only the column.

**Browser run (`npm run e2e`)**, extended:
1. Type a new note, end the session (sign out in another tab of the same browser), save →
   sign-in page.
2. Sign in → back on the form with the text restored → save works.
3. Leaving a changed form asks first.
4. A `javascript:` link is refused under the field; an `https://` link shows as an external link.

---

## 4. Merge to `main` (asked first)

After phases 1–2 pass every check:
1. Ask before merging.
2. Merge the development branch to `main` (fast-forward).
3. The deploy then:
   - applies migrations `0004_demo_crud.sql` and `0005_demo_note_url.sql` to the real database
     (new `demo_*` tables, one new column);
   - puts the demo pages live for signed-in users.
4. Check in Cloudflare (Worker → Deployments) that the build succeeded.

---

## 5. Phases

| # | Work | Done when |
|---|---|---|
| 1 | `draft.ts`, draft options in `useCrudForm`, notice + Discard in `<CrudForm>`, `clearPrivateCache` clears drafts | draft tests pass |
| 2 | `useLeaveWarning`, `<LeaveWarning>`, data-router test helper | leave-warning tests pass |
| 3 | `safeUrlSchema`, `safeHref`, `<SafeLink>` | URL tests pass |
| 4 | Demo: `url` column + migration 0005, schema, form field, `<SafeLink>` on the note pages; `draftKey` / `warnOnLeave` on the note and announcement forms | API + web tests pass |
| 5 | Browser run extended; docs: `crud-frontend.md` (drafts, leave warning, links), `apps/web/README.md`, this plan marked built, the old plan's "differences" updated | everything green |
| 6 | Ask, then merge to `main` | deploy succeeded |

Every phase: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`.
