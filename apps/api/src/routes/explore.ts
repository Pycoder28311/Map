// GET /api/explore?q=&type=&limit=&cursor= (docs/plans/41, 50): everyone's public objects (projects, folders, articles, maps) not in the
// Trash, newest first, a page at a time, for everyone signed in; `q` searches their titles (and the first words of articles and
// projects), `type` keeps one table. One query: each table's part through its own explore index (visibility, archived, created_at, id),
// joined (UNION ALL), ordered and cut to the page. Cached by nobody yet (docs/plans/50 §3: measure after the switch, then maybe 'edge')
import { EXPLORABLE, exploreFilter, type ExplorableName } from '@map/shared'
import type { ExploreItem } from '@map/shared/v2'
import { getTableColumns, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { Hono } from 'hono'
import { user } from '../db/schema'
import { HttpError } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { ctxOf, pageParams, SHARED } from './social'

/** Explore's own page size (a grid of cards) */
const EXPLORE_PAGE = 24

/** Where a page ends: the last item's date (milliseconds), table and id; newest first in that order */
type Cursor = { at: number; type: ExplorableName; id: string }

const badCursor = () => new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'cursor', message: 'Invalid cursor' }])
const encodeCursor = (c: Cursor) => btoa(JSON.stringify([c.at, c.type, c.id]))
function decodeCursor(text: string): Cursor {
  try {
    const [at, type, id] = JSON.parse(atob(text)) as [unknown, unknown, unknown]
    if (Number.isInteger(at) && typeof id === 'string' && id.length <= 64 && (EXPLORABLE as readonly unknown[]).includes(type)) {
      return { at: at as number, type: type as ExplorableName, id }
    }
  } catch {
    // below
  }
  throw badCursor()
}

/** A search as a LIKE pattern: "contains", with % _ and \ typed matched as themselves (SQLite's LIKE ignores ASCII case) */
const pattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/**
 * One table's part of the list: its public rows not in the Trash (its explore index, in its order), after the cursor, matching the
 * search, at most `limit`, each with its owner's name and picture
 */
function part(name: ExplorableName, q: string | undefined, after: Cursor | null, limit: number): SQL {
  const res = SHARED[name]
  const t = getTableColumns(res.table) as Record<string, AnySQLiteColumn>
  const preview = t.preview ? sql`${t.preview}` : sql`''`
  const like = q ? pattern(q) : null
  const search = like
    ? t.preview
      ? sql` AND (${t.title!} LIKE ${like} ESCAPE '\\' OR ${t.preview} LIKE ${like} ESCAPE '\\')`
      : sql` AND ${t.title!} LIKE ${like} ESCAPE '\\'`
    : sql``
  // After the cursor in (date desc, table desc, id desc): the table is fixed in a part, so it decides how a row of the same date compares
  let cursor = sql``
  if (after) {
    if (name < after.type) cursor = sql` AND ${t.createdAt!} <= ${after.at}`
    else if (name > after.type) cursor = sql` AND ${t.createdAt!} < ${after.at}`
    else cursor = sql` AND (${t.createdAt!}, ${t.id!}) < (${after.at}, ${after.id})`
  }
  return sql`SELECT * FROM (SELECT ${name} AS type, ${t.id!} AS id, ${t.title!} AS title, ${preview} AS preview, ${t.createdAt!} AS created_at,
    ${user.id} AS owner_id, ${user.name} AS owner_name, ${user.image} AS owner_image
    FROM ${res.table} JOIN ${user} ON ${user.id} = ${t.userId!}
    WHERE ${t.visibility!} = 'public' AND ${t.archived!} = 0${search}${cursor}
    ORDER BY ${t.createdAt!} DESC, ${t.id!} DESC LIMIT ${limit})`
}

type Row = { type: ExplorableName; id: string; title: string; preview: string; createdAt: number; ownerId: string; ownerName: string; ownerImage: string | null }

export const exploreRoutes = new Hono<AuthedEnv>().get(
  '/',
  requireAuth,
  validate('query', pageParams.extend({ limit: pageParams.shape.limit.unwrap().default(EXPLORE_PAGE) }).extend(exploreFilter.shape)),
  async (c) => {
    const ctx = ctxOf(c)
    const me = ctx.user!.id
    const query = c.req.valid('query')
    const limit = query.limit + 1
    const after = query.cursor ? decodeCursor(query.cursor) : null
    const tables = query.type ? [query.type] : [...EXPLORABLE]
    const union = sql.join(
      tables.map((name) => part(name, query.q, after, limit)),
      sql` UNION ALL `,
    )
    const rows = (await ctx.db
      .select({
        type: sql<ExplorableName>`u.type`,
        id: sql<string>`u.id`,
        title: sql<string>`u.title`,
        preview: sql<string>`u.preview`,
        createdAt: sql<number>`u.created_at`,
        ownerId: sql<string>`u.owner_id`,
        ownerName: sql<string>`u.owner_name`,
        ownerImage: sql<string | null>`u.owner_image`,
      })
      .from(sql`(${union}) AS u`)
      .orderBy(sql`u.created_at DESC, u.type DESC, u.id DESC`)
      .limit(limit)) as Row[]
    const more = rows.length === limit
    const kept = more ? rows.slice(0, -1) : rows
    const items = kept.map(
      (r): ExploreItem => ({
        type: r.type,
        id: r.id,
        title: r.title ?? '',
        preview: r.preview ?? '',
        createdAt: new Date(Number(r.createdAt)).toISOString(),
        owner: { id: r.ownerId, name: r.ownerName, image: r.ownerImage },
        mine: r.ownerId === me,
      }),
    )
    const last = kept[kept.length - 1]
    return c.json({ items, nextCursor: more && last ? encodeCursor({ at: Number(last.createdAt), type: last.type, id: last.id }) : null }, 200, {
      'Cache-Control': 'private, no-store',
    })
  },
)
