import { env } from 'cloudflare:test'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { describe, expect, it } from 'vitest'
import { afterCursor, orderFor } from '../../src/lib/crud/pagination'
import { planIndexes } from '../../src/lib/crud/table'
import { resources as realResources } from '../../src/resources'
import { allResources } from '../fixtures/resources'

const cols = (plans: { columns: string[]; unique: boolean }[]) => plans.map((p) => `${p.unique ? 'U:' : ''}${p.columns.join(',')}`)

describe('index planning rules', () => {
  it('list → (owner, filters…, sort, id); foreign keys get their own index', () => {
    expect(cols(planIndexes({ owner: 'userId', lists: [{ sort: 'createdAt' }, { filter: ['projectId'], sort: 'createdAt' }] }, ['userId', 'projectId']))).toEqual([
      'userId,createdAt,id',
      'userId,projectId,createdAt,id',
      'projectId',
    ])
  })
  it('public tables (listScope all) do not start with the owner', () => {
    expect(cols(planIndexes({ owner: 'userId', listScope: 'all', lists: [{ sort: 'createdAt' }] }, ['userId']))).toEqual(['createdAt,id', 'userId'])
  })
  it('drops indexes served by a longer one or by a unique one', () => {
    expect(cols(planIndexes({ owner: 'userId', lists: [{ sort: 'name' }], unique: [['userId', 'name']] }, ['userId']))).toEqual(['U:userId,name'])
    expect(cols(planIndexes({ lists: [{ filter: ['a'], sort: 'b' }] }, ['a']))).toEqual(['a,b,id'])
  })
  it('refuses unsafe table definitions', async () => {
    const { table, id, ownerId } = await import('../../src/lib/crud/table')
    const { text, integer } = await import('drizzle-orm/sqlite-core')
    expect(() => table('x1', { id: id(), userId: ownerId(), name: text('name') }, { owner: 'userId', lists: [{ sort: 'name' }] })).toThrow(/must be NOT NULL/)
    expect(() => table('x2', { id: id(), userId: ownerId(), n: integer('n').notNull() }, { owner: 'userId', lists: [{ filter: ['userId'], sort: 'n' }] })).toThrow(
      /owner column can't be a filter/,
    )
    expect(() => table('x3', { name: text('name').notNull() }, { lists: [{ sort: 'name' }] })).toThrow(/needs an "id"/)
  })
})

describe('every declared list of every table uses an index (EXPLAIN QUERY PLAN)', () => {
  const db = drizzle(env.DB)
  // the test-only example tables + every real resource in src/resources
  for (const res of [...allResources, ...realResources]) {
    for (const list of res.meta.lists) {
      for (const dir of ['desc', 'asc'] as const) {
        const label = `${res.name}: ${(list.filter ?? []).join('+') || 'all'} sorted by ${list.sort} ${dir}`
        it(label, async () => {
          const c = res.meta.allColumns
          const sortCol = c[list.sort]!
          const where = and(
            res.access === 'owner' ? eq(res.meta.ownerColumn!, 'u1') : undefined,
            ...(list.filter ?? []).map((f) => eq(c[f]!, c[f]!.columnType === 'SQLiteBoolean' ? true : 'x')),
            afterCursor(sortCol, res.meta.idColumn, dir, { v: sortCol.columnType === 'SQLiteTimestamp' ? 1 : 'm', id: 'i' }),
          )
          const q = db.select({ id: res.meta.idColumn }).from(res.table).where(where).orderBy(...orderFor(sortCol, res.meta.idColumn, dir)).limit(21).toSQL()
          const plan = (await env.DB.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).bind(...(q.params as unknown[])).all<{ detail: string }>()).results.map((r) => r.detail)
          const text = plan.join(' | ')
          expect(text, text).toMatch(/USING (COVERING )?INDEX|USING PRIMARY KEY/)
          expect(text, text).not.toMatch(/^SCAN \w+$|SCAN \w+ \||TEMP B-TREE/)
        })
      }
    }
  }
})

it('the check above really catches an unindexed query (sorting notes by body)', async () => {
  const { note } = await import('../fixtures/schema')
  const q = drizzle(env.DB).select({ id: note.id }).from(note).where(eq(note.userId, 'u1')).orderBy(note.body).limit(21).toSQL()
  const text = (await env.DB.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).bind(...(q.params as unknown[])).all<{ detail: string }>()).results.map((r) => r.detail).join(' | ')
  expect(text).toMatch(/TEMP B-TREE/)
})
