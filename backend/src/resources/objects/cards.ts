import type { ExplorableName, ProfileObject } from '@map/shared'
import { sql, type SQL } from 'drizzle-orm'
import * as schema from '../../db/schema'
import { objectRights, user } from '../../db/schema'
import type { Ctx } from '../../lib/crud'
import type { OwnedTable } from '../../lib/ownedTable'

export const tableOf = (name: ExplorableName) => schema[name] as unknown as OwnedTable

type Part = {
  /** Joins after the table (before its owner): e.g. the likes that point at it */
  join?: SQL
  /** More conditions, each starting with AND */
  where?: SQL
  /** What the rows are ordered by across the parts (e.g. the like's id); 0 when the caller orders them itself */
  sortKey?: SQL
  /** ORDER BY … LIMIT … of this part */
  orderLimit?: SQL
}

/**
 * One table's part of a list of cards (the profile's tabs, docs/plans/42): its rows that `me` may read and that are not in the Trash
 * (theirs, public, or with a right of theirs: the right's unique index), each with what its card shows and its owner. Parts are joined
 * with UNION ALL and read by readCards
 */
export function cardPart(name: ExplorableName, me: string, part: Part = {}): SQL {
  const t = tableOf(name)
  const preview = 'preview' in t ? sql`${t.preview}` : sql`''`
  return sql`SELECT * FROM (SELECT ${name} AS type, ${t.id} AS id, ${t.title} AS title, ${preview} AS preview, ${t.createdAt} AS created_at,
    ${user.id} AS owner_id, ${user.name} AS owner_name, ${user.image} AS owner_image, ${part.sortKey ?? sql`0`} AS sort_key
    FROM ${t}${part.join ?? sql``} JOIN ${user} ON ${user.id} = ${t.userId}
    LEFT JOIN ${objectRights} ON ${objectRights.objectType} = ${name} AND ${objectRights.objectId} = ${t.id} AND ${objectRights.userId} = ${me}
    WHERE ${t.archived} = 0 AND (${t.userId} = ${me} OR ${t.visibility} = 'public' OR ${objectRights.id} IS NOT NULL)${part.where ?? sql``}
    ${part.orderLimit ?? sql``})`
}

export type CardRow = { card: ProfileObject; sortKey: number }

/** Reads the parts (cardPart) as one query: by `sort_key` newest first and at most `limit` when given, else as they come */
export async function readCards(ctx: Ctx, me: string, parts: SQL[], limit?: number): Promise<CardRow[]> {
  if (parts.length === 0) return []
  const union = sql.join(parts, sql` UNION ALL `)
  const query = ctx.db
    .select({
      type: sql<ExplorableName>`u.type`,
      id: sql<number>`u.id`,
      title: sql<string>`u.title`,
      preview: sql<string>`u.preview`,
      createdAt: sql<number>`u.created_at`,
      ownerId: sql<string>`u.owner_id`,
      ownerName: sql<string>`u.owner_name`,
      ownerImage: sql<string | null>`u.owner_image`,
      sortKey: sql<number>`u.sort_key`,
    })
    .from(sql`(${union}) AS u`)
    .$dynamic()
  const rows = await (limit === undefined ? query : query.orderBy(sql`u.sort_key DESC`).limit(limit))
  return rows.map((r) => ({
    sortKey: Number(r.sortKey),
    card: {
      type: r.type,
      id: Number(r.id),
      title: r.title ?? '',
      preview: r.preview ?? '',
      createdAt: new Date(Number(r.createdAt) * 1000).toISOString(),
      owner: { id: r.ownerId, name: r.ownerName, image: r.ownerImage },
      mine: r.ownerId === me,
    },
  }))
}
