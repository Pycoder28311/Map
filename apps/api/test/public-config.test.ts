// The public config is written INTO the page by the Worker (src/lib/public-config.ts), instead of a
// GET /api/public-config request. The React build isn't there in tests, so a stand-in asset server
// answers like Cloudflare's would (index.html for pages, files as they are).
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { PUBLIC_CONFIG_ELEMENT_ID, publicConfigSchema, publicConfigTag } from '@backendformat/shared'
import { describe, expect, it } from 'vitest'
import worker from '../src/index'
import { publicConfig, publicConfigFromVars } from '../src/lib/public-config'
import { getConfig } from '../src/lib/config'
import { BASE } from './helpers'

const PAGE = '<!doctype html><html><head><title>BackendFormat</title></head><body><div id="root"></div></body></html>'
const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'self'; script-src 'self'",
  'x-frame-options': 'DENY',
  etag: '"abc"',
  'cache-control': 'public, max-age=0, must-revalidate',
}

let assetRequests: Request[] = []
const ASSETS = {
  fetch: async (input: Request) => {
    assetRequests.push(input)
    if (input.headers.get('if-none-match') === '"abc"') return new Response(null, { status: 304, headers: { etag: '"abc"' } })
    if (new URL(input.url).pathname === '/robots.txt') return new Response('User-agent: *', { headers: { 'content-type': 'text/plain' } })
    return new Response(PAGE, { headers: PAGE_HEADERS })
  },
} as unknown as Fetcher

async function get(path: string, vars: Record<string, string> = {}, headers: HeadersInit = {}) {
  const ctx = createExecutionContext()
  const res = await worker.fetch(new Request(BASE + path, { headers }), { ...env, ...vars, ASSETS } as typeof env, ctx)
  await waitOnExecutionContext(ctx)
  return res
}

/** The config the page carries (as the website reads it: lib/app-config.ts) */
async function configIn(res: Response) {
  const html = await res.text()
  const m = html.match(new RegExp(`<script id="${PUBLIC_CONFIG_ELEMENT_ID}" type="application/json">(.*?)</script>`))
  expect(m, html).not.toBeNull()
  expect(html.indexOf(m![0])).toBeLessThan(html.indexOf('</head>')) // inside <head>, before the app starts
  return publicConfigSchema.parse(JSON.parse(m![1]!))
}

describe('public config in the page', () => {
  it('every page (/, /auth/sign-in, any SPA path) carries it, with the values of this deploy', async () => {
    for (const path of ['/', '/auth/sign-in', '/notes/123']) {
      expect(await configIn(await get(path))).toEqual({ appName: 'BackendFormat', email: false, google: false, turnstileSiteKey: null, securityLog: true, emailVerification: false, uploads: true, filesUrl: 'http://localhost:8787/api/files', emailCodes: false })
    }
    const on = await get('/', {
      RESEND_API_KEY: 're_x',
      EMAIL_FROM: 'A <a@example.com>',
      GOOGLE_CLIENT_ID: 'gid',
      GOOGLE_CLIENT_SECRET: 'google-secret-value',
      TURNSTILE_SITE_KEY: 'site-key',
      TURNSTILE_SECRET_KEY: 'turnstile-secret-value',
    })
    const html = await on.clone().text()
    expect(await configIn(on)).toEqual({ appName: 'BackendFormat', email: true, google: true, turnstileSiteKey: 'site-key', securityLog: true, emailVerification: false, uploads: true, filesUrl: 'http://localhost:8787/api/files', emailCodes: false })
    // never a secret: only the public site key and on/off flags
    for (const secret of ['re_x', 'google-secret-value', 'turnstile-secret-value', 'gid', env.BETTER_AUTH_SECRET]) {
      expect(html).not.toContain(secret)
    }
  })

  it('the page keeps its security headers and is never cached as the plain file', async () => {
    const res = await get('/')
    expect(res.headers.get('content-security-policy')).toBe(PAGE_HEADERS['content-security-policy'])
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('etag')).toBeNull() // a 304 would bring back a page without (or with an old) config
    // a conditional request still gets the full page with the config
    assetRequests = []
    const again = await get('/', {}, { 'if-none-match': '"abc"' })
    expect(again.status).toBe(200)
    expect(assetRequests[0]!.headers.get('if-none-match')).toBeNull()
    await configIn(again)
  })

  it('files that are not HTML pass through untouched', async () => {
    const res = await get('/robots.txt')
    expect(await res.text()).toBe('User-agent: *')
  })

  it('a value can never close the tag or open a comment', () => {
    const tag = publicConfigTag({ appName: '</script><script>alert(1)</script><!--&', email: false, google: false, turnstileSiteKey: null, securityLog: false, emailVerification: false, uploads: false, filesUrl: null, emailCodes: false })
    expect(tag.match(/</g)).toHaveLength(2) // only the tag's own opening and closing
    const json = tag.slice(tag.indexOf('>') + 1, tag.lastIndexOf('<'))
    expect(JSON.parse(json).appName).toBe('</script><script>alert(1)</script><!--&')
  })

  it('only the fields of the shared schema are written, whatever is passed', () => {
    const extra = { ...publicConfig(getConfig(env)), secret: 'x' } as never
    expect(publicConfigTag(extra)).not.toContain('secret')
  })

  it('the Vite dev server gets the same config from the same variables', () => {
    expect(publicConfigFromVars({ APP_NAME: 'Dev', BETTER_AUTH_URL: 'http://localhost:5173', BETTER_AUTH_SECRET: 'x'.repeat(32), TURNSTILE_SITE_KEY: 's', TURNSTILE_SECRET_KEY: 't' })).toEqual({
      appName: 'Dev',
      email: false,
      google: false,
      turnstileSiteKey: 's',
      securityLog: false, // not set → off
      emailVerification: false,
      uploads: false,
      filesUrl: null,
      emailCodes: false,
    })
    expect(() => publicConfigFromVars({ APP_NAME: 'Dev', BETTER_AUTH_URL: 'http://localhost:5173', BETTER_AUTH_SECRET: 'x'.repeat(32), GOOGLE_CLIENT_ID: 'half' })).toThrow()
  })
})
