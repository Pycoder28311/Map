// BackendFormat's end-to-end run of the sign-in flows and the admin gate, adapted to Map (docs/plans/53): a real browser, the real
// app, the LOCAL database (never the real one). How to run it: see the top of map.e2e.ts (both use the same local Worker).
// Map's differences from BackendFormat's run: sign-up confirms the email first (the account is confirmed in the local database),
// the pages land on /dashboard, and signing out is the Profile page's button. Screenshots go to E2E_OUT (default: e2e/out, git-ignored).
import { chromium, type Page } from 'playwright'
import { BASE, OUT, PASSWORD, check, fakeIp, localSql, signIn, signUp, status, step } from './helpers.ts'

async function signOut(page: Page) {
  await page.goto(`${BASE}/profile`)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.waitForURL((url) => url.pathname.startsWith('/auth/sign-in') || url.pathname === '/')
}

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, extraHTTPHeaders: { 'cf-connecting-ip': fakeIp() } })
const page = await context.newPage()
try {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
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
  step('the config is in the page (no request for it); signed up, "check your email" shown')

  // an unconfirmed account can't sign in; helpers.signUp confirmed this one in the local database
  await signIn(page, email)
  await page.waitForURL((url) => url.pathname === '/dashboard')
  await page.goto(`${BASE}/profile`)
  await page.getByText(`Signed in as ${email}`).waitFor()
  await page.goto(`${BASE}/dashboard`)
  await page.screenshot({ path: `${OUT}/auth-1-dashboard.png`, fullPage: true })
  step('signed in with the password → /dashboard')

  await signOut(page)
  await page.goto(`${BASE}/dashboard`)
  await page.waitForURL((url) => url.pathname === '/auth/sign-in')
  check(new URL(page.url()).searchParams.get('next') === '/dashboard', 'signed out: /dashboard → sign-in with next=/dashboard')
  await signIn(page, email)
  step('signed out (the Dashboard asks to sign in again), then in again')

  // ── not found, the moved pages, and the admin gate for a normal user ──
  await page.goto(`${BASE}/no-such-page`)
  await page.getByRole('heading', { name: 'Page not found' }).waitFor()
  await page.goto(`${BASE}/account`)
  await page.waitForURL(`${BASE}/profile`)
  // Map doesn't mount BackendFormat's /api/admin yet (apps/api/src/routes/admin.ts is not in index.ts): it is a 404 for everyone,
  // and the admin gate is checked on the user page only
  check((await status(page, '/api/admin/anything')) === 404, 'admin API: 404')
  step('unknown page → the wrong path map ("Page not found"); /account → /profile; /api/admin answers 404')

  // ── an admin: a password session has no admin power, a passkey session has ──
  localSql(`UPDATE user SET role = 'admin' WHERE email = '${email}'`)
  await signOut(page)
  await signIn(page, email)
  await page.goto(`${BASE}/profile`)
  await page.getByText('(admin: sign in with your passkey to use admin pages)').waitFor()
  step('admin with a password session: asked for a passkey')

  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  // the user page's "Passkeys" card (its heading, then the card around it)
  const pk = page.getByRole('heading', { name: 'Passkeys' }).locator('xpath=../..')
  await pk.locator('input[placeholder="e.g. My phone"]').fill('Virtual device')
  if (await pk.locator('input[name=password]').count()) await pk.locator('input[name=password]').fill(PASSWORD)
  await pk.getByRole('button', { name: 'Add a passkey' }).click()
  await pk.getByText('Passkey added.').waitFor()
  step('added a passkey')

  await signOut(page)
  // a new address: this run loads more pages in a minute than the API's per-address limit allows (the user page loads the account's lists)
  await context.setExtraHTTPHeaders({ 'cf-connecting-ip': fakeIp() })
  await page.goto(`${BASE}/auth/sign-in`)
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await page.getByRole('button', { name: 'Login with a passkey' }).click()
  await page.waitForURL(`${BASE}/dashboard`)
  await page.goto(`${BASE}/profile`)
  await page.getByText('(admin)', { exact: false }).first().waitFor()
  check(!(await page.getByText('sign in with your passkey to use admin pages').count()), 'active admin: no passkey prompt')
  await page.screenshot({ path: `${OUT}/auth-2-account-admin.png`, fullPage: true })
  step('passkey sign-in → active admin')

  // ── removed routes stay removed (the site never calls them; they answer 404) ──
  const used = apiPaths.size
  check(![...apiPaths].some((p) => p.startsWith('/api/auth/admin/') || p === '/api/me'), 'no request to a removed route')
  // (Map keeps /api/public-config: the desktop app has no page for the Worker to write the config into)
  for (const p of ['/api/me', '/api/health', '/api/auth/ok', '/api/auth/admin/list-users']) {
    check((await status(page, p)) === 404, `${p} → 404`)
  }
  step(`removed routes answer 404 (${used} different /api paths used)`)
  check(cspViolations.length === 0, `no Content-Security-Policy violation: ${cspViolations.join(' | ')}`)
  check(pageErrors.length === 0, `no error in the page: ${pageErrors.join(' | ')}`)
  step('no Content-Security-Policy violation, no page error')
  console.log('\nALL PASSED')
} catch (err) {
  await page.screenshot({ path: `${OUT}/auth-failure.png`, fullPage: true }).catch(() => {})
  console.log(`Failed at ${page.url()}; screenshot: ${OUT}/auth-failure.png`)
  throw err
} finally {
  await browser.close()
}
