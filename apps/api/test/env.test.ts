import { describe, expect, it } from 'vitest'
import type { Bindings } from '../src/bindings'
import { EnvError, getEnv } from '../src/lib/env'
import { ipKey } from '../src/middleware/rate-limit'

/** A fresh env object every time (getEnv caches per object) */
const envWith = (vars: Record<string, string>) =>
  ({
    APP_NAME: 'Test',
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    DB: {},
    AUTH_STRICT: {},
    AUTH_EMAIL: {},
    API_GENERAL: {},
    ADMIN: {},
    ...vars,
  }) as unknown as Bindings

const missing = (vars: Record<string, string>) => {
  try {
    getEnv(envWith(vars))
    return []
  } catch (err) {
    if (err instanceof EnvError) return err.names
    throw err
  }
}

describe('production refuses to run without Turnstile', () => {
  const keys = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' }

  it('a public https site without the keys is misconfigured', () => {
    expect(missing({ BETTER_AUTH_URL: 'https://example.com' })).toContain('TURNSTILE_SITE_KEY')
    expect(missing({ BETTER_AUTH_URL: 'https://example.com', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: ' ' })).toContain(
      'TURNSTILE_SITE_KEY',
    )
  })

  it('with both keys it runs', () => {
    expect(missing({ BETTER_AUTH_URL: 'https://example.com', ...keys })).toEqual([])
  })

  it('local development (http://localhost) still runs without them', () => {
    expect(missing({ BETTER_AUTH_URL: 'http://localhost:5173' })).toEqual([])
    expect(missing({ BETTER_AUTH_URL: 'http://127.0.0.1:8787' })).toEqual([])
  })
})

describe('ipKey: the rate-limit key of an address', () => {
  it('IPv4 stays as it is', () => {
    expect(ipKey('203.0.113.7')).toBe('203.0.113.7')
    expect(ipKey('unknown')).toBe('unknown')
  })

  it('IPv6: the first 64 bits, whatever way the address is written', () => {
    const k = '2001:db8:0:1::/64'
    for (const ip of ['2001:db8:0:1::1', '2001:db8:0:1:ffff:ffff:ffff:ffff', '2001:0DB8:0000:0001:0:0:0:9', '2001:db8:0:1:a::b']) {
      expect(ipKey(ip), ip).toBe(k)
    }
    expect(ipKey('2001:db8:0:2::1')).not.toBe(k)
    expect(ipKey('::1')).toBe('0:0:0:0::/64')
  })

  it('IPv4 written as IPv6 is not grouped (it is one IPv4 address)', () => {
    expect(ipKey('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7')
  })
})
