import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import '../../src/db/schema' // registers the real CRUD tables
import { CRUD_TABLE_NAMES } from '../../src/lib/crud/table'
import '../fixtures/schema' // and the test-only ones

const tables = async () =>
  new Map((await env.DB.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all<{ name: string; sql: string }>()).results.map((r) => [r.name, r.sql]))

describe('CRUD tables are WITHOUT ROWID (scripts/generate-migration.mjs)', () => {
  it('every table made with table() / junction() — real and test-only — after the migrations', async () => {
    const all = await tables()
    expect(CRUD_TABLE_NAMES.size).toBeGreaterThan(5) // the test-only tables, at least
    for (const name of CRUD_TABLE_NAMES) {
      expect(all.has(name), `${name} exists`).toBe(true)
      expect(all.get(name), `${name} must be WITHOUT ROWID: was the migration made with npm run db:generate?`).toMatch(/\)\s*WITHOUT ROWID\s*$/i)
    }
  })
  it('other tables (Better Auth, logs) are left as they are', async () => {
    const all = await tables()
    for (const name of ['user', 'session', 'account', 'auth_event']) expect(all.get(name)).not.toMatch(/WITHOUT ROWID/i)
  })
})
