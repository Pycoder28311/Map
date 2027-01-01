// Map's end-to-end run (docs/plans/53): its main flows in a real browser, against the real app with the LOCAL database (never the
// real one). Two accounts: an owner, and a reader the owner shares an article with. How to run it (and auth.e2e.ts):
//   npm run build:web && npm run db:migrate:local
//   cd apps/api && npx wrangler dev --port 8788 --var RESEND_API_KEY:e2e-no-email --var PASSWORD_BREACH_CHECK:off \
//     --var BETTER_AUTH_URL:http://localhost:8788
//       (a fake Resend key: sign-up's confirmation email fails quietly instead of being sent; restart it after each build,
//        the Worker keeps the page it read first)
//   E2E_BASE=http://localhost:8788 npm run e2e -w apps/web
// Screenshots go to E2E_OUT (default: e2e/out, git-ignored). Setting up what has no simple click path (a folder, the share, a
// trashed folder) goes through the API with the page's own session; what is checked is clicked through.
import { writeFileSync } from 'node:fs'
import { chromium, type BrowserContext, type Page } from 'playwright'
import { BASE, OUT, api, check, fakeIp, localSql, signIn, signUp, status, step } from './helpers.ts'

type Row = { id: string; title: string; version: number; archived: boolean }

// A real 8×8 PNG (the upload checks the file's bytes, not its name)
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC',
  'base64',
)
const pngPath = `${OUT}/e2e-picture.png`
writeFileSync(pngPath, PNG)

const browser = await chromium.launch()
const pageErrors: string[] = []
async function newPage(context: BrowserContext, who: string) {
  const page = await context.newPage()
  page.on('pageerror', (e) => pageErrors.push(`${who}: ${e.message}`))
  // refused API answers, printed as they happen (a failure further on is easier to read)
  page.on('response', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/') && r.status() >= 400) console.log(`  (${who}: ${r.request().method()} ${u.pathname} → ${r.status()})`)
  })
  return page
}
const contextOf = () => browser.newContext({ viewport: { width: 1400, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': fakeIp() } })
const owner = await newPage(await contextOf(), 'owner')
const reader = await newPage(await contextOf(), 'reader')
const workspace = (kind: string, id: string) => `${BASE}/workspace?layout=1&panels=${kind}:${id}`
/** Waits for the page's request matching `method path…` and returns its status */
const answered = (page: Page, method: string, path: RegExp) =>
  page.waitForResponse((r) => r.request().method() === method && path.test(new URL(r.url()).pathname)).then((r) => r.status())

/** The /api requests a screen makes when it opens (docs/request-costs.md "Page opens"): printed at the end */
const opens: string[] = []
async function measureOpen(page: Page, label: string, url: string, ready: () => Promise<unknown>) {
  const calls: string[] = []
  const onRequest = (r: { url(): string; method(): string }) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/')) calls.push(`${r.method()} ${u.pathname.replace(/[0-9a-f-]{36}/g, ':id')}`)
  }
  page.on('request', onRequest)
  await page.goto(url)
  await ready()
  // what the screen asks for after it shows (a quiet network; something that keeps asking must not stop the run)
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  page.off('request', onRequest)
  opens.push(`| ${label} | ${calls.length} | ${[...new Set(calls)].map((c) => `\`${c}\`${calls.filter((x) => x === c).length > 1 ? ` ×${calls.filter((x) => x === c).length}` : ''}`).join(', ')} |`)
}

let page = owner
try {
  const stamp = Date.now()
  const ownerEmail = `e2e-owner-${stamp}@example.com`
  const readerEmail = `e2e-reader-${stamp}@example.com`

  // ── sign up and sign in (both accounts) ──
  await signUp(owner, ownerEmail, 'Owner')
  await signIn(owner, ownerEmail)
  await signUp(reader, readerEmail, 'Reader')
  await signIn(reader, readerEmail)
  const readerId = String(localSql(`SELECT id FROM user WHERE email = '${readerEmail}'`)[0]?.id)
  step('two accounts signed up (confirmed in the local database) and signed in')

  // ── a project (the Dashboard's dialog), a folder in it, a note in the folder ──
  await owner.getByRole('button', { name: 'Create project' }).click()
  const dialog = owner.getByRole('dialog', { name: 'New project' })
  await dialog.getByRole('textbox', { name: 'Title' }).fill('E2E project')
  const made = answered(owner, 'POST', /^\/api\/projects$/)
  await dialog.getByRole('button', { name: 'Create' }).click()
  check((await made) === 201, 'project created')
  // in the sidebar the projects are in the dropdown of its "Projects" label, the new one selected
  await owner.getByRole('button', { name: 'Choose a project' }).click()
  await owner.getByRole('menu', { name: 'Choose a project' }).locator('[aria-checked=true]', { hasText: 'E2E project' }).waitFor()
  await owner.getByRole('button', { name: 'Choose a project' }).click()
  const project = (await api<{ items: Row[] }>(owner, 'GET', '/api/projects?archived=false&limit=10')).items.find((p) => p.title === 'E2E project')!
  check(project, 'the project is listed')
  const folder = await api<Row>(owner, 'POST', '/api/folders', { title: 'E2E folder', projectId: project.id })
  const note = await api<Row>(owner, 'POST', '/api/notes', { title: 'E2E note', content: '<p>In the folder</p>', folderId: folder.id })
  await owner.goto(workspace('note', note.id))
  await owner.getByText('In the folder').waitFor()
  step('project made in the Dashboard dialog (selected in the sidebar\'s dropdown); a folder in it and a note in the folder open')

  // ── an article with a link and a picture ──
  const article = await api<Row>(owner, 'POST', '/api/articles', {
    title: 'E2E article',
    folderId: folder.id,
    content: '<p>See <a href="https://example.com/e2e">the site</a> and <a href="javascript:alert(1)">a bad link</a>.</p>',
  })
  await owner.goto(workspace('article', article.id))
  const link = owner.getByRole('link', { name: 'the site' })
  await link.waitFor()
  check((await link.getAttribute('href')) === 'https://example.com/e2e', 'the link keeps its address')
  check(!(await owner.locator('main a[href^="javascript:"]').count()), 'a javascript: link is not kept')
  // the infobox picture: the app's own upload (lib/api/images.ts: BackendFormat's checks, then POST /api/files)
  const chooser = owner.waitForEvent('filechooser')
  await owner.getByRole('button', { name: 'Add picture' }).click()
  const uploaded = answered(owner, 'POST', /^\/api\/files$/)
  await (await chooser).setFiles(pngPath)
  check((await uploaded) === 201, 'picture uploaded')
  const picture = owner.locator('main img[src*="/api/files/"]').first()
  await picture.waitFor()
  await owner.waitForFunction((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0, await picture.elementHandle())
  await owner.screenshot({ path: `${OUT}/map-1-article.png` })
  step('article: the link kept, a javascript: link dropped, a picture uploaded and shown')

  // ── shared with the reader: they see it, comment on it, and can't edit it ──
  await api(owner, 'POST', '/api/follows', { userId: readerId })
  const invitation = await api<{ id: string }>(owner, 'POST', '/api/invitations', {
    type: 'collaboration',
    recipientId: readerId,
    objectType: 'articles',
    objectId: article.id,
    payload: { role: 'reader' },
  })
  await api(reader, 'PATCH', `/api/invitations/${invitation.id}`, { status: 'accepted' })
  page = reader
  await reader.goto(`${BASE}/dashboard`)
  await reader.getByRole('button', { name: 'Show what is shared with me' }).click()
  await reader.getByRole('navigation', { name: 'Main' }).getByText('E2E article').click()
  await reader.getByRole('link', { name: 'the site' }).waitFor()
  await reader.getByRole('button', { name: 'Write a comment…' }).click()
  await reader.keyboard.type('Nice article')
  const commented = answered(reader, 'POST', /^\/api\/comments$/)
  await reader.keyboard.press('Control+Enter')
  check((await commented) === 201, 'comment sent')
  await reader.getByRole('article', { name: 'Comment of Reader' }).getByText('Nice article').waitFor()
  const edit = await reader.evaluate(
    ({ id }) => fetch(`/api/articles/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Taken over' }) }).then((r) => r.status),
    { id: article.id },
  )
  check(edit === 403 || edit === 404, `a reader can't edit (got ${edit})`)
  await reader.screenshot({ path: `${OUT}/map-2-shared.png` })
  step(`shared as reader: in "Shared with me", opened, commented; editing refused (${edit})`)
  page = owner

  // ── a map: draw, save (Ctrl+S), branch ──
  const map = await api<Row>(owner, 'POST', '/api/maps', { title: 'E2E map' })
  await owner.goto(workspace('map', map.id))
  const canvas = owner.locator('main canvas').first()
  await canvas.waitFor()
  // (the loading hourglass lies over it a moment longer, and takes the pointer)
  await owner.locator('.loading-overlay').waitFor({ state: 'detached' })
  const box = (await canvas.boundingBox())!
  const [x, y] = [box.x + box.width / 2 - 100, box.y + box.height / 2]
  await owner.mouse.move(x, y)
  await owner.mouse.down()
  for (let i = 1; i <= 10; i++) await owner.mouse.move(x + i * 20, y + i * 5)
  await owner.mouse.up()
  await owner.getByRole('button', { name: 'Undo (Ctrl+Z)' }).and(owner.locator(':enabled')).waitFor()
  const saved = answered(owner, 'PUT', /^\/api\/maps\/[^/]+\/file$/)
  await owner.keyboard.press('Control+s')
  check((await saved) === 200, 'map saved')
  const afterSave = await api<Row & { fileVersion: number; fileSize: number }>(owner, 'GET', `/api/maps/${map.id}`)
  check(afterSave.fileVersion >= 1 && afterSave.fileSize > 0, `the map has a saved file (${JSON.stringify(afterSave)})`)
  await owner.getByLabel('Map editor').getByRole('button', { name: 'More: E2E map' }).click()
  const branched = answered(owner, 'POST', /^\/api\/maps\/[^/]+\/branches$/)
  await owner.getByRole('menuitem', { name: 'Create branch' }).click()
  await owner.getByRole('button', { name: 'Create new branch' }).click() // its name field holds "Branch 1"
  check([200, 201].includes(await branched), 'branch made')
  await owner.getByText('No branches yet').waitFor({ state: 'detached' })
  await owner.screenshot({ path: `${OUT}/map-3-map.png` })
  step('map: a line drawn, saved with Ctrl+S, a branch made')

  // ── the Trash: restore a folder, then delete it for good ──
  await api(owner, 'PATCH', `/api/folders/${folder.id}`, { archived: true })
  await owner.goto(`${BASE}/dashboard`)
  await owner.getByRole('button', { name: /^Trash/ }).click()
  const restored = answered(owner, 'PATCH', new RegExp(`^/api/folders/${folder.id}$`))
  await owner.getByRole('button', { name: 'Restore E2E folder' }).click()
  check((await restored) === 200, 'folder restored')
  check(!(await api<Row>(owner, 'GET', `/api/folders/${folder.id}`)).archived, 'the folder is out of the Trash')
  step('a trashed folder restored from the Trash')

  await api(owner, 'PATCH', `/api/folders/${folder.id}`, { archived: true })
  await owner.goto(`${BASE}/dashboard`)
  await owner.getByRole('button', { name: /^Trash/ }).click()
  await owner.getByRole('button', { name: 'Delete E2E folder for good' }).click()
  const removed = answered(owner, 'DELETE', new RegExp(`^/api/folders/${folder.id}$`))
  await owner.getByRole('button', { name: 'Yes, delete' }).click() // ConfirmDelete asks first
  check([200, 204].includes(await removed), 'folder deleted')
  check((await status(owner, `/api/folders/${folder.id}`)) === 404, 'the folder is gone')
  step('deleted for good (ConfirmDelete asked first)')

  // ── an old address with a number id opens the new one ──
  const ownerId = String(localSql(`SELECT id FROM user WHERE email = '${ownerEmail}'`)[0]?.id)
  const oldId = 900_000_000 + (stamp % 99_999_999)
  localSql(`INSERT INTO legacy_id ("table", old_id, new_id, user_id) VALUES ('articles', ${oldId}, '${article.id}', '${ownerId}')`)
  await owner.goto(workspace('article', String(oldId)))
  await owner.waitForURL((url) => (url.searchParams.get('panels') ?? '').includes(`article:${article.id}`))
  await owner.getByRole('link', { name: 'the site' }).waitFor()
  step('an old address (article:<number>) opened the article at its new address')

  // ── what each main screen asks for when it opens (a full page load, signed in) ──
  // five full loads in a row: each account gets a new address first, or the local API_GENERAL limit (120 requests a minute per
  // address) is reached by this run itself
  await owner.context().setExtraHTTPHeaders({ 'cf-connecting-ip': fakeIp() })
  await reader.context().setExtraHTTPHeaders({ 'cf-connecting-ip': fakeIp() })
  await measureOpen(owner, 'Dashboard', `${BASE}/dashboard`, () => owner.getByRole('heading', { name: 'Build Something Great!' }).waitFor())
  await measureOpen(owner, 'An article', workspace('article', article.id), () => owner.getByRole('link', { name: 'the site' }).waitFor())
  await measureOpen(owner, 'A map', workspace('map', map.id), () => owner.locator('main canvas').first().waitFor())
  await measureOpen(owner, 'A note', workspace('note', note.id), () => owner.locator('main').first().waitFor())
  await measureOpen(reader, 'A shared article (reader)', workspace('article', article.id), () => reader.getByRole('link', { name: 'the site' }).waitFor())
  console.log(['', '| Screen (full load) | Requests | Which |', '|---|---|---|', ...opens].join('\n'))

  // ── sign out ──
  await owner.goto(`${BASE}/profile`)
  await owner.getByRole('button', { name: 'Sign out' }).click()
  await owner.waitForURL((url) => url.pathname.startsWith('/auth/sign-in') || url.pathname === '/')
  check((await status(owner, '/api/projects')) === 401, 'signed out: the API answers 401')
  step('signed out')

  check(pageErrors.length === 0, `no error in the pages: ${pageErrors.join(' | ')}`)
  console.log('\nALL PASSED')
} catch (err) {
  await page.screenshot({ path: `${OUT}/map-failure.png`, fullPage: true }).catch(() => {})
  console.log(`Failed at ${page.url()}; screenshot: ${OUT}/map-failure.png`)
  if (pageErrors.length) console.log('Page errors:', pageErrors)
  throw err
} finally {
  await browser.close()
}
