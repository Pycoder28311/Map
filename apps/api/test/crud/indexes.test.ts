import { env } from 'cloudflare:test'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { describe, expect, it } from 'vitest'
import { visibleRows } from '../../src/lib/crud/access'
import { afterCursor, afterKeys, orderFor, orderForKeys } from '../../src/lib/crud/pagination'
import { fixedOrder, planIndexes } from '../../src/lib/crud/table'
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
  it('ownerFromFilter: the index starts with the own-rows link and also serves its foreign key', () => {
    expect(
      cols(planIndexes({ owner: 'userId', lists: [{ sort: 'createdAt' }, { filter: ['projectId'], sort: 'createdAt', ownerFromFilter: true }] }, ['userId', 'projectId'])),
    ).toEqual(['userId,createdAt,id', 'projectId,createdAt,id']) // no separate projectId index
  })
  it('drops indexes served by a longer one or by a unique one', () => {
    expect(cols(planIndexes({ owner: 'userId', lists: [{ sort: 'name' }], unique: [['userId', 'name']] }, ['userId']))).toEqual(['U:userId,name'])
    expect(cols(planIndexes({ lists: [{ filter: ['a'], sort: 'b' }] }, ['a']))).toEqual(['a,b,id'])
  })
  it('trash: the Trash flag follows the owner in every list index', () => {
    expect(cols(planIndexes({ owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt' }, { filter: ['projectId'], sort: 'title' }] }, ['userId', 'projectId']))).toEqual([
      'userId,archived,createdAt,id',
      'userId,archived,projectId,title,id',
      'projectId',
    ])
  })
  it('a fixed mixed order is stored in its directions; a uniform one is not', () => {
    const plans = planIndexes(
      { owner: 'userId', lists: [{ sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] }, { sort: 'pinned', dir: 'desc' }] },
      ['userId'],
    )
    expect(plans).toEqual([
      { columns: ['userId', 'pinned', 'position', 'id'], unique: false, desc: ['pinned'] },
      { columns: ['userId', 'pinned', 'id'], unique: false },
    ])
  })
  it("a mixed index's leading ascending columns serve a shorter index (the owner's foreign key)", () => {
    const fixed = { sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] } as const
    expect(cols(planIndexes({ owner: 'userId', lists: [fixed] }, ['userId']))).toEqual(['userId,pinned,position,id'])
    // a column stored descending can't serve an ascending one
    expect(cols(planIndexes({ lists: [{ ...fixed, filter: [] }] }, ['pinned']))).toEqual(['pinned,position,id', 'pinned'])
  })
  it('refuses unsafe table definitions', async () => {
    const { table, id, ownerId } = await import('../../src/lib/crud/table')
    const { text, integer } = await import('drizzle-orm/sqlite-core')
    expect(() => table('x1', { id: id(), userId: ownerId(), name: text('name') }, { owner: 'userId', lists: [{ sort: 'name' }] })).toThrow(/must be NOT NULL/)
    expect(() => table('x2', { id: id(), userId: ownerId(), n: integer('n').notNull() }, { owner: 'userId', lists: [{ filter: ['userId'], sort: 'n' }] })).toThrow(
      /owner column can't be a filter/,
    )
    expect(() => table('x3', { name: text('name').notNull() }, { lists: [{ sort: 'name' }] })).toThrow(/needs an "id"/)
    // ownerFromFilter only on an owner table, with exactly one filter that is a ref() column
    expect(() =>
      table('x4', { id: id(), userId: ownerId(), n: integer('n').notNull(), k: text('k').notNull() }, { owner: 'userId', lists: [{ filter: ['k'], sort: 'n', ownerFromFilter: true }] }),
    ).toThrow(/ownerFromFilter/)
    // trash: a NOT NULL boolean, never also a list filter or the owner
    const { archived } = await import('../../src/lib/crud/table')
    expect(() => table('x5', { id: id(), userId: ownerId(), gone: text('gone').notNull(), n: integer('n').notNull() }, { owner: 'userId', trash: 'gone', lists: [{ sort: 'n' }] })).toThrow(/NOT NULL boolean/)
    // then: needs a fixed dir, known NOT NULL keys, never the sort key, id or a filter again
    expect(() => table('x7', { id: id(), userId: ownerId(), a: integer('a').notNull(), b: integer('b').notNull() }, { owner: 'userId', lists: [{ sort: 'a', then: [{ key: 'b', dir: 'asc' }] }] })).toThrow(/fixed "dir"/)
    expect(() => table('x8', { id: id(), userId: ownerId(), a: integer('a').notNull(), b: integer('b') }, { owner: 'userId', lists: [{ sort: 'a', dir: 'desc', then: [{ key: 'b', dir: 'asc' }] }] })).toThrow(/must be NOT NULL/)
    expect(() => table('x9', { id: id(), userId: ownerId(), a: integer('a').notNull() }, { owner: 'userId', lists: [{ sort: 'a', dir: 'desc', then: [{ key: 'id', dir: 'asc' }] }] })).toThrow(/can't be a "then" key/)
    expect(() => table('x6', { id: id(), userId: ownerId(), archived: archived(), n: integer('n').notNull() }, { owner: 'userId', trash: 'archived', lists: [{ filter: ['archived'], sort: 'n' }] })).toThrow(/every list filters by it/)
  })
  it('ref(): cascade is NOT NULL unless notNull: false (an optional link that goes with its row)', async () => {
    const { table, id, ref } = await import('../../src/lib/crud/table')
    const { getTableColumns } = await import('drizzle-orm')
    const node = table(
      'x_tree',
      { id: id(), rootId: ref('root_id', (): never => node.id as never, 'cascade'), parentId: ref('parent_id', (): never => node.id as never, 'cascade', { notNull: false }) },
      { lists: [] },
    )
    const c = getTableColumns(node)
    expect([c.rootId.notNull, c.parentId.notNull]).toEqual([true, false])
  })
  it('extra: CHECKs and hand-written indexes next to the generated ones', async () => {
    const { table, id, ownerId } = await import('../../src/lib/crud/table')
    const { integer, check, uniqueIndex, getTableConfig } = await import('drizzle-orm/sqlite-core')
    const { sql } = await import('drizzle-orm')
    const t = table(
      'x_extra',
      { id: id(), userId: ownerId(), n: integer('n').notNull(), open: integer('open', { mode: 'boolean' }).notNull() },
      {
        owner: 'userId',
        lists: [{ sort: 'n' }],
        extra: (c) => [check('x_extra_n', sql`${c.n} BETWEEN 1 AND 5`), uniqueIndex('x_extra_open_once').on(c.userId).where(sql`${c.open} = 1`)],
      },
    )
    const config = getTableConfig(t)
    expect(config.checks.map((c) => c.name)).toEqual(['x_extra_n'])
    expect(config.indexes.map((i) => i.config.name)).toEqual(['x_extra_user_id_n_id_idx', 'x_extra_open_once'])
  })
})

describe('every declared list of every table uses an index (EXPLAIN QUERY PLAN)', () => {
  const db = drizzle(env.DB)
  // the test-only example tables + every real resource in src/resources
  for (const res of [...allResources, ...realResources]) {
    for (const list of res.meta.lists) {
      // a fixed-order list (ListSpec `dir`) has one direction; the others both
      const fixed = fixedOrder(list)
      for (const dir of fixed ? [list.dir!] : (['desc', 'asc'] as const)) {
        const label = `${res.name}: ${(list.filter ?? []).join('+') || 'all'} sorted by ${fixed ? fixed.map((k) => `${k.key} ${k.dir}`).join(', ') : `${list.sort} ${dir}`}`
        it(label, async () => {
          const c = res.meta.allColumns
          const sortCol = c[list.sort]!
          const sample = (col: (typeof c)[string]) => (col.columnType === 'SQLiteTimestamp' || col.columnType === 'SQLiteBoolean' ? 1 : 'm')
          const keys = fixed?.map((k) => ({ column: k.key === 'id' ? res.meta.idColumn : c[k.key]!, dir: k.dir }))
          const where = and(
            res.access === 'owner' || res.access === 'shared' ? visibleRows(res, { id: 'u1' }, { ownerByFilter: list.ownerFromFilter }) : undefined,
            ...(list.filter ?? []).map((f) => eq(c[f]!, c[f]!.columnType === 'SQLiteBoolean' ? true : 'x')),
            // a table with a Trash: every list filters by it (rows not in the Trash by default)
            ...(res.meta.info.options.trash ? [eq(c[res.meta.info.options.trash]!, false)] : []),
            keys
              ? afterKeys(keys, keys.map((k, i) => (i === keys.length - 1 ? 'i' : sample(k.column))))
              : afterCursor(sortCol, res.meta.idColumn, dir, { v: sample(sortCol), id: 'i' }),
          )
          const orderBy = keys ? orderForKeys(keys) : orderFor(sortCol, res.meta.idColumn, dir)
          const q = db.select({ id: res.meta.idColumn }).from(res.table).where(where).orderBy(...orderBy).limit(21).toSQL()
          const plan = (await env.DB.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).bind(...(q.params as unknown[])).all<{ detail: string }>()).results.map((r) => r.detail)
          const text = plan.join(' | ')
          expect(text, text).toMatch(/USING (COVERING )?INDEX|USING PRIMARY KEY/)
          expect(text, text).not.toMatch(/^SCAN \w+$|SCAN \w+ \||TEMP B-TREE/)
          // …and the index planned for THIS list, not another one that merely avoids sorting
          // (e.g. the owner's "newest" index, which would read all of the user's rows)
          const owner = res.meta.ownerKey && (res.meta.info.options.listScope ?? 'owner') === 'owner' && !list.ownerFromFilter ? [res.meta.ownerKey] : []
          const trash = res.meta.info.options.trash ? [res.meta.info.options.trash] : []
          const wanted = [...new Set([...owner, ...trash, ...(list.filter ?? []), ...(fixed ? fixed.map((k) => k.key) : [list.sort, 'id'])])]
          const starts = (long: string[], short: string[]) => short.every((k, i) => long[i] === k)
          const planned = res.meta.info.indexes.find((p) => starts(p.columns, wanted) || (p.unique && starts(wanted, p.columns)))!
          const name = `${res.meta.info.name}_${planned.columns.map((k) => c[k]!.name).join('_')}${planned.desc ? '_mixed' : ''}_${planned.unique ? 'unique' : 'idx'}`
          expect(text, `${label} should use ${name}: ${text}`).toContain(`INDEX ${name}`)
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
