import { exports } from 'cloudflare:workers'

export const BASE = 'http://localhost:8787'
export const STRONG_PASSWORD = 'Xq7#vLm2pR9!tZ'

let ipCounter = 0
/** A new client IP, so rate limits from other tests don't interfere */
export const newIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${(ipCounter % 250) + 1}`

/** A tiny browser: keeps cookies between requests and sends same-origin headers */
export class Client {
  cookies = new Map<string, string>()
  constructor(
    public ip = newIp(),
    private handler: (req: Request) => Response | Promise<Response> = (req) => exports.default.fetch(req),
  ) {}

  async fetch(path: string, init: RequestInit & { json?: unknown } = {}) {
    const headers = new Headers(init.headers)
    headers.set('cf-connecting-ip', this.ip)
    if (!headers.has('origin')) headers.set('origin', BASE)
    if (this.cookies.size) headers.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '))
    let body = init.body
    if (init.json !== undefined) {
      headers.set('content-type', 'application/json')
      body = JSON.stringify(init.json)
    }
    const res = await this.handler(
      new Request(BASE + path, { ...init, headers, body, method: init.method ?? (body ? 'POST' : 'GET'), redirect: 'manual' }),
    )
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';')
      const i = pair!.indexOf('=')
      const name = pair!.slice(0, i)
      const value = pair!.slice(i + 1)
      if (value === '' || /max-age=0/i.test(cookie)) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
    return res
  }

  post(path: string, json: unknown = {}, headers?: HeadersInit) {
    return this.fetch(path, { method: 'POST', json, headers })
  }

  signUp(email: string, password = STRONG_PASSWORD, name = 'Test User') {
    return this.post('/api/auth/sign-up/email', { email, password, name })
  }

  signIn(email: string, password = STRONG_PASSWORD) {
    return this.post('/api/auth/sign-in/email', { email, password })
  }

  /** The signed-in user and session, as the website gets them (Better Auth's get-session), or null */
  async session() {
    const res = await this.fetch('/api/auth/get-session')
    return (await res.json()) as { user: { id: string; name: string; email: string; role: string; image: string | null }; session: { id: string; createdAt: string; strongAuth?: boolean; impersonatedBy?: string | null } } | null
  }

  /** The signed-in user's id (throws when signed out) */
  async userId() {
    const s = await this.session()
    if (!s) throw new Error('not signed in')
    return s.user.id
  }
}

/** Waits for background work (security log writes) to land */
export async function eventually<T>(fn: () => Promise<T | undefined | null | false>, ms = 2000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error('timed out waiting')
    await new Promise((r) => setTimeout(r, 25))
  }
}
