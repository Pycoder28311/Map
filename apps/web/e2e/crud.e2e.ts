// One end-to-end run of the reusable CRUD frontend through the demo pages, in a real browser,
// against the real app with the LOCAL database (never the real one). How to run it:
//   npm run build && npm run db:migrate:local
//   (apps/api/.dev.vars with BETTER_AUTH_URL=http://localhost:8787 and PASSWORD_BREACH_CHECK=off)
//   npm run dev:api            # wrangler dev on http://localhost:8787, in another terminal
//   npm run e2e -w apps/web    # this file (first time: npx playwright install chromium)
// Screenshots go to E2E_OUT (default: e2e/out, git-ignored).
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright'

const BASE = process.env.E2E_BASE ?? 'http://localhost:8787'
const OUT = process.env.E2E_OUT ?? new URL('./out', import.meta.url).pathname
const API_DIR = new URL('../../api', import.meta.url).pathname
const PASSWORD = 'Xq7#vLm2pR9!tZ'
/** Announcements are shared by all admins: a unique word keeps runs apart */
const RUN = Date.now().toString(36)
mkdirSync(OUT, { recursive: true })

/** A statement on the LOCAL database (only used to make the test user an admin) */
const localSql = (sql: string) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql], { cwd: API_DIR, stdio: 'pipe' })
const step = (m: string) => console.log('•', m)
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(`FAILED: ${message}`)
}

async function signUp(page: Page, email: string) {
  await page.goto(`${BASE}/auth/sign-up`)
  await page.fill('input[name=name]', 'E2E')
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.fill('input[name=confirm]', PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL(`${BASE}/`)
}

async function signInWithPassword(page: Page, email: string) {
  await page.evaluate(() => fetch('/api/auth/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
  await page.goto(`${BASE}/auth/sign-in`)
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`${BASE}/`)
}

// Local runs only: wrangler dev takes the client address from this header (Cloudflare sets it in
// production), so each run gets its own rate-limit bucket (120 API requests a minute per address)
const fakeIp = () => `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': fakeIp() } })
const page = await context.newPage()
try {
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  page.on('dialog', (d) => void d.accept()) // the browser's "leave site?" prompt on full page loads
  const requests: { method: string; url: string; body: string | null }[] = []
  const apiPaths = new Set<string>() // every /api path the site called
  page.on('request', (r) => {
    if (r.url().includes('/api/demo-') || r.url().includes('/api/admin/demo-')) requests.push({ method: r.method(), url: r.url(), body: r.postData() })
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/')) apiPaths.add(u.pathname)
  })

  const email = `e2e-crud-${Date.now()}@example.com`
  await page.goto(`${BASE}/auth/sign-up`)
  const config = await page.evaluate(() => JSON.parse(document.getElementById('app-config')?.textContent ?? 'null'))
  check(config && typeof config.appName === 'string' && typeof config.email === 'boolean' && !('password' in config), `config in the page: ${JSON.stringify(config)}`)
  await signUp(page, email)
  step('the config is in the page (no request for it); signed up')

  // ── projects and tags ──
  await page.goto(`${BASE}/demo/projects`)
  await page.getByLabel('New project *').fill('House')
  await page.getByRole('button', { name: 'Add project' }).click()
  await page.getByText('Project created.').waitFor()
  await page.getByRole('link', { name: 'House' }).waitFor()
  step('created a project')

  await page.goto(`${BASE}/demo/tags`)
  for (const name of ['red', 'blue']) {
    await page.getByLabel('New tag *').fill(name)
    await page.getByRole('button', { name: 'Add tag' }).click()
    await page.getByRole('listitem').filter({ hasText: name }).waitFor()
  }
  await page.getByLabel('New tag *').fill('red')
  await page.getByRole('button', { name: 'Add tag' }).click()
  await page.getByText('This already exists.').waitFor()
  step('created tags; a duplicate name shows "This already exists."')

  // ── create a note with both relations ──
  await page.goto(`${BASE}/demo/notes/new`)
  await page.getByRole('button', { name: 'Create note' }).click()
  await page.getByText('Enter a title').waitFor()
  await page.waitForFunction(() => document.activeElement?.getAttribute('name') === 'title', null, { timeout: 2000 }) // focus on the first error
  check(!requests.some((r) => r.method === 'POST' && r.url.endsWith('/api/demo-notes')), 'nothing sent while invalid')
  step('invalid form: error under the field, focus on it, nothing sent')
  await page.getByLabel('Title *').fill('  Buy milk  ')
  await page.getByLabel('Details').fill('2 litres')
  await page.getByLabel('Project').selectOption({ label: 'House' })
  await page.getByRole('checkbox', { name: 'red' }).check()
  await page.getByLabel('Link').fill('javascript:alert(1)')
  await page.getByRole('button', { name: 'Create note' }).click()
  await page.getByText('Enter a web address starting with https://').waitFor()
  check(!requests.some((r) => r.method === 'POST' && r.url.endsWith('/api/demo-notes')), 'unsafe link: nothing sent')
  step('a javascript: link is refused under the field, nothing sent')
  await page.getByLabel('Link').fill('https://example.com/milk')
  await page.screenshot({ path: `${OUT}/1-new-note.png`, fullPage: true })
  await page.getByRole('button', { name: 'Create note' }).click()
  await page.getByRole('heading', { name: 'Buy milk' }).waitFor()
  await page.getByText('Tags: red').waitFor()
  const post = requests.find((r) => r.method === 'POST' && r.url.endsWith('/api/demo-notes'))!
  const sent = JSON.parse(post.body!)
  check(sent.title === 'Buy milk' && sent.tagIds.length === 1 && sent.projectId && !('userId' in sent), 'create body cleaned')
  const link = page.getByRole('link', { name: /example\.com\/milk/ })
  check((await link.getAttribute('target')) === '_blank' && (await link.getAttribute('rel')) === 'noopener noreferrer nofollow', 'external link is safe')
  step('created a note with a project, a tag and an https link (opens in a new tab, noopener)')
  await page.screenshot({ path: `${OUT}/2-note.png`, fullPage: true })

  // more notes for paging (same session, another address: they don't count against the page's limit)
  const bulkIp = fakeIp()
  for (let i = 1; i <= 21; i++) {
    const res = await context.request.post(`${BASE}/api/demo-notes`, {
      data: { title: `Note ${String(i).padStart(2, '0')}` },
      headers: { origin: BASE, 'cf-connecting-ip': bulkIp },
    })
    check(res.status() === 201, `bulk create ${res.status()}`)
  }

  // ── list: load more, filters, sort ──
  await page.goto(`${BASE}/demo/notes`)
  await page.getByRole('listitem').first().waitFor()
  check((await page.getByRole('listitem').count()) === 20, 'first page has 20 rows')
  await page.getByRole('button', { name: 'Load more' }).click()
  await page.getByRole('link', { name: 'Buy milk' }).waitFor()
  check((await page.getByRole('listitem').count()) === 22, 'all 22 after Load more')
  step('list: 20 rows, Load more → 22')
  await page.getByLabel('Project').selectOption({ label: 'House' })
  await page.waitForURL(/project=/)
  await page.waitForFunction(() => document.querySelectorAll('li').length === 1)
  step('filter by project → 1 note')
  await page.goto(`${BASE}/demo/projects`)
  await page.getByRole('link', { name: 'House' }).click()
  await page.getByRole('heading', { name: 'House' }).waitFor()
  await page.getByRole('link', { name: 'Buy milk' }).waitFor()
  check(requests.some((r) => r.method === 'GET' && /\/api\/demo-notes\?.*projectId=/.test(r.url)), "project page: the notes list filtered by the project")
  step("the project page lists its notes (through the filtered notes list)")
  await page.goto(`${BASE}/demo/notes`)
  await page.getByLabel('Project').selectOption({ label: 'Any project' })
  await page.getByLabel('Sort').selectOption({ label: 'Title A–Z' })
  await page.waitForFunction(() => document.querySelector('li a')?.textContent === 'Buy milk')
  step('sort by title A–Z')
  await page.screenshot({ path: `${OUT}/3-list.png`, fullPage: true })

  // ── edit: only the changed fields are sent ──
  await page.getByRole('listitem').filter({ hasText: 'Buy milk' }).getByRole('link', { name: 'Edit' }).click()
  await page.getByLabel('Title *').waitFor()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByText('No changes.').waitFor()
  await page.getByRole('checkbox', { name: 'blue' }).check()
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByText(/Tags: (red, blue|blue, red)/).waitFor()
  const patch = requests.filter((r) => r.method === 'PATCH').at(-1)!
  check(Object.keys(JSON.parse(patch.body!)).join() === 'tagIds', `edit sends only tagIds, sent ${patch.body}`)
  step('edit: "No changes." without a request; then only tagIds sent')

  // ── toggle done (optimistic) and delete with confirm ──
  await page.goto(`${BASE}/demo/notes?sort=title`)
  const row = page.getByRole('listitem').filter({ hasText: 'Buy milk' })
  await row.getByRole('checkbox', { name: 'Done: Buy milk' }).click() // click, not check(): the box follows the cache a moment later
  await row.locator('s').waitFor()
  step('toggled done (shown at once)')
  const noteId = new URL(await row.getByRole('link', { name: 'Buy milk' }).evaluate((a) => (a as HTMLAnchorElement).href)).pathname.split('/').pop()!
  await row.getByRole('button', { name: 'Delete' }).click()
  await row.getByRole('button', { name: 'Yes, delete' }).waitFor()
  await page.screenshot({ path: `${OUT}/4-confirm-delete.png`, fullPage: true })
  await row.getByRole('button', { name: 'Yes, delete' }).click()
  await page.getByRole('link', { name: 'Buy milk' }).waitFor({ state: 'detached' })
  step('deleted after confirming')

  // ── leave warning: unsaved changes ask first ──
  await page.goto(`${BASE}/demo/notes/new`)
  await page.getByLabel('Title *').fill('Leaving soon')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await page.getByRole('alertdialog').getByText('You have unsaved changes. Leave this page?').waitFor()
  await page.screenshot({ path: `${OUT}/4b-leave-warning.png`, fullPage: true })
  await page.getByRole('button', { name: 'Stay' }).click()
  check(new URL(page.url()).pathname === '/demo/notes/new', 'Stay stays')
  await page.getByRole('link', { name: 'Notes', exact: true }).click()
  await page.getByRole('button', { name: 'Leave' }).click()
  await page.waitForURL(`${BASE}/demo/notes`)
  step('leaving a changed form asks first: Stay stays, Leave leaves')

  // ── draft: the session ends while saving; after signing in again the text is back ──
  await page.goto(`${BASE}/demo/notes/new`)
  await page.getByRole('heading', { name: 'New note' }).waitFor()
  check((await page.getByLabel('Title *').inputValue()) === '', 'Leave dropped the draft')
  await page.getByLabel('Title *').fill('Written before the session ended')
  await page.getByLabel('Details').fill('Long text the user must not lose')
  await context.clearCookies() // the session is gone (expired / signed out elsewhere)
  await page.getByRole('button', { name: 'Create note' }).click()
  await page.waitForURL(/\/auth\/sign-in\?next=%2Fdemo%2Fnotes%2Fnew/)
  step('session ended while saving → sign-in page (no "leave?" question)')
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`${BASE}/demo/notes/new`)
  await page.getByText('Your unsaved changes were restored.').waitFor()
  check((await page.getByLabel('Title *').inputValue()) === 'Written before the session ended', 'title restored')
  check((await page.getByLabel('Details').inputValue()) === 'Long text the user must not lose', 'details restored')
  await page.screenshot({ path: `${OUT}/4c-draft-restored.png`, fullPage: true })
  await page.getByRole('button', { name: 'Create note' }).click()
  await page.getByRole('heading', { name: 'Written before the session ended' }).waitFor()
  check((await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('crud-draft:')).length)) === 0, 'draft removed after saving')
  step('signed in again → back on the form with the text restored → saved; draft removed')

  // ── another user can't see a note ──
  const secretId = await page.evaluate(async () => {
    const r = await fetch('/api/demo-notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Secret' }) })
    return ((await r.json()) as { id: string }).id
  })
  const other = await browser.newContext({ extraHTTPHeaders: { 'cf-connecting-ip': fakeIp() } })
  const otherPage = await other.newPage()
  await signUp(otherPage, `e2e-other-${Date.now()}@example.com`)
  await otherPage.goto(`${BASE}/demo/notes/${secretId}`)
  await otherPage.getByRole('heading', { name: 'Page not found' }).waitFor() // the generic error page
  check((await otherPage.evaluate((id) => fetch(`/api/demo-notes/${id}`).then((r) => r.status), secretId)) === 404, 'other user gets 404')
  await otherPage.goto(`${BASE}/no-such-page`)
  await otherPage.getByRole('heading', { name: 'Page not found' }).waitFor()
  await otherPage.goto(`${BASE}/admin/demo-announcements`)
  await otherPage.getByRole('heading', { name: 'Page not found' }).waitFor()
  check((await otherPage.evaluate(() => fetch('/api/admin/demo-announcements').then((r) => r.status))) === 404, 'admin API: 404 for a user')
  await other.close()
  step("another user can't open the note (404 page); unknown address → 404 page; admin page and API → 404")
  check(noteId.length > 0, 'note id read')

  // ── admin table: password admin is asked for a passkey; passkey admin can create ──
  localSql(`UPDATE user SET role = 'admin' WHERE email = '${email}'`)
  await signInWithPassword(page, email)
  await page.goto(`${BASE}/admin/demo-announcements`)
  await page.getByText('Admin tools need a passkey sign-in').waitFor()
  check((await page.evaluate(() => fetch('/api/admin/demo-announcements').then((r) => r.status))) === 403, 'API refuses')
  step('admin with a password session: asked for a passkey; API answers 403')

  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  await page.goto(`${BASE}/auth/account`)
  const pk = page.locator('section', { has: page.getByRole('heading', { name: 'Passkeys' }) })
  await pk.locator('input[placeholder="e.g. My phone"]').fill('Virtual device')
  await pk.locator('input[name=password]').fill(PASSWORD)
  await pk.getByRole('button', { name: 'Add a passkey' }).click()
  await pk.getByText('Passkey added.').waitFor()
  await page.goto(`${BASE}/admin/demo-announcements`)
  await page.getByRole('button', { name: 'Sign in with your passkey' }).click()
  await page.getByRole('heading', { name: 'Announcements (demo)' }).waitFor()
  step('passkey sign-in → the admin table opens')

  await page.getByLabel('Title *').fill(`Maintenance on Sunday ${RUN}`)
  await page.getByLabel('Text').fill('From 10:00 to 11:00')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByText('Announcement created.').waitFor()
  await page.getByRole('cell', { name: `Maintenance on Sunday ${RUN}` }).waitFor()
  await page.getByRole('row', { name: new RegExp(`Maintenance on Sunday ${RUN}`) }).getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('heading', { name: /Edit/ }).waitFor()
  const editForm = page.locator('section', { has: page.getByRole('heading', { name: /Edit/ }) })
  await editForm.getByLabel('Title *').fill(`Maintenance on Monday ${RUN}`)
  await editForm.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('cell', { name: `Maintenance on Monday ${RUN}` }).waitFor()
  check(requests.some((r) => r.method === 'PATCH' && r.url.includes('/api/admin/demo-announcements/')), 'admin URL used')
  await page.screenshot({ path: `${OUT}/5-admin-table.png`, fullPage: true })
  step('admin: created and edited an announcement through /api/admin/demo-announcements')

  const removed = [...apiPaths].filter(
    (p) => p === '/api/me' || p === '/api/public-config' || p === '/api/health' || p.startsWith('/api/auth/admin/') || p === '/api/admin/audit-log' || /^\/api\/demo-projects\/[^/]+\/notes$/.test(p),
  )
  check(removed.length === 0, `no request to a removed route: ${removed.join(', ')}`)
  for (const p of ['/api/me', '/api/public-config', '/api/health', '/api/auth/verify-password', '/api/auth/ok', '/api/auth/admin/list-users', '/api/admin/audit-log']) {
    const status = await page.evaluate((path) => fetch(path, { method: path.includes('verify') ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: path.includes('verify') ? '{}' : undefined }).then((r) => r.status), p)
    check(status === 404, `${p} → ${status}`)
  }
  step(`no request to a removed route; they answer 404 (${apiPaths.size} different /api paths used)`)
  console.log('\nALL PASSED')
} catch (err) {
  await page.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {})
  console.log(`Failed at ${page.url()}; screenshot: ${OUT}/failure.png`)
  throw err
} finally {
  await browser.close()
}
