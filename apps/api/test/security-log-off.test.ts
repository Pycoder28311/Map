// The security log is OFF by default (wrangler.jsonc "SECURITY_LOG": false). Off means: nothing is
// written or read for it, GET /api/me/events answers 404, the page says so, the cron does nothing.
// (The other tests run with it on: vitest.config.ts.)
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import wranglerConfig from '../wrangler.jsonc?raw'
import worker from '../src/index'
import { getConfig } from '../src/lib/config'
import { getEnv } from '../src/lib/env'
import { measuredD1, type QueryCost } from '../src/lib/crud/stats'
import { Client, STRONG_PASSWORD } from './helpers'

let costs: QueryCost[] = []
const off = { ...env, SECURITY_LOG: false, DB: measuredD1(env.DB, (q) => costs.push(q)) } as unknown as typeof env
const handler = async (req: Request) => {
  const ctx = createExecutionContext()
  const res = await worker.fetch(req, off, ctx)
  await waitOnExecutionContext(ctx)
  return res
}

describe('security log off (the default)', () => {
  it('wrangler.jsonc ships with SECURITY_LOG: false', () => {
    expect(wranglerConfig).toMatch(/"SECURITY_LOG":\s*false/)
  })

  it('sign-up, sign-in, a failed sign-in and a password change write nothing to it', async () => {
    const email = `off-${crypto.randomUUID().slice(0, 8)}@example.com`
    const c = new Client(undefined, handler)
    costs = []
    expect((await c.signUp(email)).status).toBe(200)
    expect((await new Client(undefined, handler).signIn(email, 'wrong-password-1')).status).toBe(401)
    expect((await new Client(undefined, handler).signIn(email)).status).toBe(200)
    expect((await c.post('/api/auth/change-password', { currentPassword: STRONG_PASSWORD, newPassword: 'Another-strong-pw-9' })).status).toBe(200)
    await new Promise((r) => setTimeout(r, 200))
    expect(costs.filter((q) => /auth_event/.test(q.sql))).toEqual([])
    const id = await c.userId()
    expect(await env.DB.prepare('SELECT 1 FROM auth_event WHERE user_id = ?').bind(id).first()).toBeNull()
  })

  it('GET /api/me/events answers 404 like an unknown path; the page config says off', async () => {
    const c = new Client(undefined, handler)
    await c.signUp(`off2-${crypto.randomUUID().slice(0, 8)}@example.com`)
    const res = await c.fetch('/api/me/events')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' })
    expect(getConfig(off).securityLog).toBe(false)
  })

  it('the daily cleanup does nothing', async () => {
    costs = []
    await worker.scheduled(createScheduledController(), off)
    expect(costs).toEqual([])
  })

  it('one switch: true / "true" / "on" turn it on; missing / false / "false" / "off" leave it off; anything else is an error', () => {
    for (const v of [true, 'true', 'on', ' TRUE ']) expect(getEnv({ ...env, SECURITY_LOG: v } as typeof env).SECURITY_LOG).toBe(true)
    for (const v of [undefined, false, 'false', 'off', '']) expect(getEnv({ ...env, SECURITY_LOG: v } as typeof env).SECURITY_LOG).toBe(false)
    expect(() => getEnv({ ...env, SECURITY_LOG: 'yes please' } as typeof env)).toThrow(/SECURITY_LOG/)
  })
})
