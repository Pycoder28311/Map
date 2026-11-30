// One end-to-end run of the sign-in flows and the admin gate, in a real browser, against the real
// app with the LOCAL database (never the real one). How to run it:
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
mkdirSync(OUT, { recursive: true })

/** A statement on the LOCAL database (only used to make the test user an admin) */
const localSql = (sql: string) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql], { cwd: API_DIR, stdio: 'pipe' })
const step = (m: string) => console.log('•', m)
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(`FAILED: ${message}`)
}
const status = (page: Page, path: string) => page.evaluate((p) => fetch(p).then((r) => r.status), path)

async function signUp(page: Page, email: string) {
  await page.goto(`${BASE}/auth/sign-up`)
  await page.fill('input[name=name]', 'E2E')
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.fill('input[name=confirm]', PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL(`${BASE}/`)
}

async function signOut(page: Page) {
  await page.goto(`${BASE}/`)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('button', { name: 'Sign in' }).waitFor()
}

async function signInWithPassword(page: Page, email: string) {
  await page.goto(`${BASE}/auth/sign-in`)
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(`${BASE}/`)
}

// Local runs only: wrangler dev takes the client address from this header (Cloudflare sets it in
// production), so each run gets its own rate-limit bucket
const fakeIp = () => `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': fakeIp() } })
const page = await context.newPage()
try {
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  // the Content-Security-Policy (public/_headers, no 'unsafe-inline'): nothing on the pages may break it
  const cspViolations: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) cspViolations.push(m.text())
  })
  const apiPaths = new Set<string>() // every /api path the site called
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/')) apiPaths.add(u.pathname)
  })

  // ── sign up, sign out, sign in ──
  const email = `e2e-auth-${Date.now()}@example.com`
  await page.goto(`${BASE}/auth/sign-up`)
  const config = await page.evaluate(() => JSON.parse(document.getElementById('app-config')?.textContent ?? 'null'))
  check(config && typeof config.appName === 'string' && typeof config.email === 'boolean' && !('password' in config), `config in the page: ${JSON.stringify(config)}`)
  await signUp(page, email)
  await page.getByText(`You are logged in as ${email}`).waitFor()
  await page.screenshot({ path: `${OUT}/1-home.png`, fullPage: true })
  step('the config is in the page (no request for it); signed up and signed in')

  await signOut(page)
  await signInWithPassword(page, email)
  await page.getByText(`You are logged in as ${email}`).waitFor()
  step('signed out, then in again with the password')

  // ── not found, and the admin gate for a normal user ──
  await page.goto(`${BASE}/no-such-page`)
  await page.getByRole('heading', { name: 'Page not found' }).waitFor()
  check((await status(page, '/api/admin/anything')) === 404, 'admin API: 404 for a user')
  step('unknown page → "Page not found"; the admin API answers 404 to a user')

  // ── an admin: a password session has no admin power, a passkey session has ──
  localSql(`UPDATE user SET role = 'admin' WHERE email = '${email}'`)
  await signOut(page)
  await signInWithPassword(page, email)
  await page.goto(`${BASE}/auth/account`)
  await page.getByText('(admin: sign in with your passkey to use admin pages)').waitFor()
  check((await status(page, '/api/admin/anything')) === 403, 'admin API: 403 for a password session')
  step('admin with a password session: asked for a passkey; the admin API answers 403')

  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  const pk = page.locator('section', { has: page.getByRole('heading', { name: 'Passkeys' }) })
  await pk.locator('input[placeholder="e.g. My phone"]').fill('Virtual device')
  await pk.locator('input[name=password]').fill(PASSWORD)
  await pk.getByRole('button', { name: 'Add a passkey' }).click()
  await pk.getByText('Passkey added.').waitFor()
  step('added a passkey')

  await signOut(page)
  await page.goto(`${BASE}/auth/sign-in`)
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click()
  await page.waitForURL(`${BASE}/`)
  await page.goto(`${BASE}/auth/account`)
  await page.getByText(`(admin)`, { exact: false }).first().waitFor()
  check(!(await page.getByText('sign in with your passkey to use admin pages').count()), 'active admin: no passkey prompt')
  // past the gate: an unknown admin path is a plain 404, no longer the 403 "sign in with a passkey"
  check((await status(page, '/api/admin/anything')) === 404, 'active admin passes the gate')
  await page.screenshot({ path: `${OUT}/2-account-admin.png`, fullPage: true })
  step('passkey sign-in → active admin')

  // ── removed routes stay removed (the site never calls them; they answer 404) ──
  const used = apiPaths.size
  check(![...apiPaths].some((p) => p.startsWith('/api/auth/admin/') || p === '/api/me'), 'no request to a removed route')
  for (const p of ['/api/me', '/api/public-config', '/api/health', '/api/auth/ok', '/api/auth/admin/list-users']) {
    check((await status(page, p)) === 404, `${p} → 404`)
  }
  step(`removed routes answer 404 (${used} different /api paths used)`)
  check(cspViolations.length === 0, `no Content-Security-Policy violation: ${cspViolations.join(' | ')}`)
  step('no Content-Security-Policy violation on any page')
  console.log('\nALL PASSED')
} catch (err) {
  await page.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {})
  console.log(`Failed at ${page.url()}; screenshot: ${OUT}/failure.png`)
  throw err
} finally {
  await browser.close()
}
