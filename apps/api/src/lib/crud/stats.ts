// Development-only cost logging: with CRUD_STATS=on (in .dev.vars, never in production), every CRUD
// request logs the rows D1 read and wrote, from D1's own counters. Tests use the same wrapper.
import { drizzle } from 'drizzle-orm/d1'
import type { CrudDb } from './define'

export type QueryCost = { sql: string; read: number; written: number }

/** Wraps a D1 binding so every statement reports its rows read / written to `onQuery` */
export function measuredD1(db: D1Database, onQuery: (q: QueryCost) => void): D1Database {
  const track = (sql: string, r: unknown) => {
    const m = (r as { meta?: { rows_read?: number; rows_written?: number } } | null)?.meta
    if (m) onQuery({ sql: sql.replace(/\s+/g, ' '), read: m.rows_read ?? 0, written: m.rows_written ?? 0 })
  }
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement =>
    new Proxy(stmt, {
      get(t, k) {
        if (k === 'bind') return (...a: unknown[]) => wrap(t.bind(...a), sql)
        if (k === 'all' || k === 'run') {
          return async (...a: unknown[]) => {
            const r = await (t[k] as (...x: unknown[]) => Promise<unknown>)(...a)
            track(sql, r)
            return r
          }
        }
        if (k === 'first') {
          return async (col?: string) => {
            const r = await t.all<Record<string, unknown>>()
            track(sql, r)
            const row = r.results[0] ?? null
            return col ? (row?.[col] ?? null) : row
          }
        }
        if (k === 'raw') {
          // raw() has no counters. A read runs twice: raw() for the rows (all() would merge two columns
          // of the same name, e.g. two joined tables' `id`), all() for the counters. A write runs once,
          // with all() (its RETURNING names are one table's, so unique)
          return async (o?: { columnNames?: boolean }) => {
            if (/^\s*select\b/i.test(sql)) {
              const rows = await (o?.columnNames ? t.raw({ columnNames: true }) : t.raw())
              track(sql, await t.all())
              return rows
            }
            const r = await t.all<Record<string, unknown>>()
            track(sql, r)
            const rows = r.results.map((x) => Object.values(x))
            return o?.columnNames ? [Object.keys(r.results[0] ?? {}), ...rows] : rows
          }
        }
        const v = Reflect.get(t, k)
        return typeof v === 'function' ? v.bind(t) : v
      },
    })
  return new Proxy(db, {
    get(t, k) {
      if (k === 'prepare') return (sql: string) => wrap(t.prepare(sql), sql)
      if (k === 'batch') {
        return async (s: D1PreparedStatement[]) => {
          const r = await t.batch(s)
          r.forEach((x) => track('(batch)', x))
          return r
        }
      }
      const v = Reflect.get(t, k)
      return typeof v === 'function' ? v.bind(t) : v
    },
  })
}

const plain = new WeakMap<object, CrudDb>()

/** The CRUD system's database for a request: plain (cached), or measured when CRUD_STATS=on */
export function crudDb(env: { DB: D1Database; CRUD_STATS?: string }, label: () => string): { db: CrudDb; done: () => void } {
  if (env.CRUD_STATS !== 'on') {
    let db = plain.get(env)
    if (!db) plain.set(env, (db = drizzle(env.DB)))
    return { db, done: () => {} }
  }
  const costs: QueryCost[] = []
  const db = drizzle(measuredD1(env.DB, (q) => costs.push(q)))
  return {
    db,
    done: () => {
      const read = costs.reduce((s, q) => s + q.read, 0)
      const written = costs.reduce((s, q) => s + q.written, 0)
      console.log(`[crud] ${label()} → ${costs.length} queries, rows read ${read}, rows written ${written}`)
    },
  }
}
