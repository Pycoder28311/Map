// Old ids → new ids (docs/plans/43 P7, 49 P4): for 60 days after the move to database v2, addresses, layouts and the browser's storage
// that still hold an old number id (`note:5`) are translated by the app with POST /api/legacy-ids { keys: ['note:5', …] }.
// The answer has only rows the caller may read (theirs; shared with them or public, and not in the owner's Trash): a key for any other
// row is left out exactly like one that never existed, so the route can't be used to learn which ids exist. One batch of reads (one
// per kind asked), each by legacy_id's primary key and the row's. Removed with the legacy_id table (docs/plans/54)
import { legacyIdsRequest, type LegacyIdsAnswer, type LegacyKind } from '@map/shared'
import { and, eq, inArray, isNotNull, or, type SQL } from 'drizzle-orm'
import { Hono } from 'hono'
import { getDb } from '../db'
import { articles, folders, layouts, legacyId, maps, notes, objectRight, projects } from '../db/schema'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'

/** Each kind: its table, and its name in legacy_id and object_right (shared tables) */
const KINDS = {
  project: { table: projects, name: 'projects', shared: true },
  note: { table: notes, name: 'notes', shared: true },
  folder: { table: folders, name: 'folders', shared: true },
  article: { table: articles, name: 'articles', shared: true },
  map: { table: maps, name: 'maps', shared: true },
  layout: { table: layouts, name: 'layouts', shared: false },
} as const satisfies Record<LegacyKind, unknown>

export const legacyIdRoutes = new Hono<AuthedEnv>().post('/', requireAuth, validate('json', legacyIdsRequest), async (c) => {
  const me = c.var.user.id
  const db = getDb(c.env)
  const byKind = new Map<LegacyKind, number[]>()
  for (const key of new Set(c.req.valid('json').keys)) {
    const [kind, old] = key.split(':') as [LegacyKind, string]
    byKind.set(kind, [...(byKind.get(kind) ?? []), Number(old)])
  }

  const kinds = [...byKind.keys()]
  const reads = kinds.map((kind) => {
    const { table: t, name, shared } = KINDS[kind]
    const found = and(eq(legacyId.table, name), inArray(legacyId.oldId, byKind.get(kind)!))
    if (!shared) {
      return db
        .select({ oldId: legacyId.oldId, newId: legacyId.newId })
        .from(legacyId)
        .innerJoin(t, eq(t.id, legacyId.newId))
        .where(and(found, eq(t.userId, me)))
    }
    const s = t as (typeof KINDS)['project']['table']
    // the owner; or, while it is not in the Trash, a person it is shared with, or anyone when it is public (lib/crud/share.ts)
    const readable: SQL = or(eq(s.userId, me), and(eq(s.archived, false), or(isNotNull(objectRight.role), eq(s.visibility, 'public'))))!
    return db
      .select({ oldId: legacyId.oldId, newId: legacyId.newId })
      .from(legacyId)
      .innerJoin(s, eq(s.id, legacyId.newId))
      .leftJoin(objectRight, and(eq(objectRight.resource, name), eq(objectRight.rowId, s.id), eq(objectRight.userId, me)))
      .where(and(found, readable))
  })
  const results = (await db.batch(reads as never)) as { oldId: number; newId: string }[][]

  const ids: LegacyIdsAnswer['ids'] = {}
  results.forEach((rows, i) => {
    for (const r of rows) ids[`${kinds[i]}:${r.oldId}`] = r.newId
  })
  return c.json({ ids } satisfies LegacyIdsAnswer, 200, { 'Cache-Control': 'private, no-store' })
})
