// Shared by the end-to-end runs (auth.e2e.ts, map.e2e.ts): the local site, the local database, sign-up and sign-in.
// They run against `wrangler dev` with the LOCAL database, never the real one. Start it with emails switched off
// (a fake Resend key: sending fails quietly) and the breach check off — see the comment at the top of map.e2e.ts.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import type { Page } from 'playwright'

export const BASE = process.env.E2E_BASE ?? 'http://localhost:8787'
export const OUT = process.env.E2E_OUT ?? new URL('./out', import.meta.url).pathname
export const PASSWORD = 'Xq7#vLm2pR9!tZ'
const API_DIR = new URL('../../api', import.meta.url).pathname
mkdirSync(OUT, { recursive: true })

/** A statement on the LOCAL database (wrangler d1 --local); returns the rows of a SELECT */
export function localSql(sql: string): Record<string, unknown>[] {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql], { cwd: API_DIR, stdio: 'pipe' })
  return (JSON.parse(out.toString())[0]?.results ?? []) as Record<string, unknown>[]
}

export const step = (m: string) => console.log('•', m)
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(`FAILED: ${message}`)
}

/** The status of a same-site request made by the page (its cookies included) */
export const status = (page: Page, path: string) => page.evaluate((p) => fetch(p).then((r) => r.status), path)

/** A JSON request made by the page, with its session (for setting up what the UI test doesn't click through) */
export async function api<T = unknown>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const res = await page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
      return { status: r.status, text: await r.text() }
    },
    { method, path, body },
  )
  if (res.status >= 400) throw new Error(`${method} ${path} → ${res.status}: ${res.text}`)
  return (res.text ? JSON.parse(res.text) : undefined) as T
}

// Local runs only: wrangler dev takes the client address from this header (Cloudflare sets it in
// production), so each run gets its own rate-limit bucket
export const fakeIp = () => `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`

/**
 * Creates an account through the sign-up page. Map confirms emails first (EMAIL_VERIFICATION): the page says "check your
 * email", and the account is confirmed straight in the local database instead of opening the link.
 */
export async function signUp(page: Page, email: string, name = 'E2E') {
  await page.goto(`${BASE}/auth/sign-up`)
  await page.fill('input[name=name]', name)
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.fill('input[name=confirm]', PASSWORD)
  await page.click('button[type=submit]')
  await page.getByText(email).waitFor()
  localSql(`UPDATE user SET email_verified = 1 WHERE email = '${email}'`)
}

export async function signIn(page: Page, email: string, next = '/dashboard') {
  await page.goto(`${BASE}/auth/sign-in?next=${encodeURIComponent(next)}`)
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', PASSWORD)
  await page.locator('form button[type=submit]').click()
  await page.waitForURL(`${BASE}${next}`)
}
