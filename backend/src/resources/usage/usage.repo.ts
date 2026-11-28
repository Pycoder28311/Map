import { FREE_PLAN, USAGE_LABEL, type Usage, type UsageKey } from '@map/shared'
import { eq, sql } from 'drizzle-orm'
import { articles, images, maps, notes } from '../../db/schema'
import { userId, type Ctx } from '../../lib/crud'

const MB = 1024 * 1024

/**
 * What I use of my plan (the profile's Billing, docs/plans/42): my articles, maps and notes (the Trash too: they are kept), and the storage
 * of my map files and uploaded images. One read: a count or a sum per table, each through its owner's index
 */
export async function usageOf(ctx: Ctx): Promise<Usage> {
  const me = userId(ctx)
  const count = (table: typeof articles) => sql<number>`(SELECT count(*) FROM ${table} WHERE ${eq(table.userId, me)})`
  const row = await ctx.db
    .select({
      articles: count(articles),
      maps: count(maps),
      notes: count(notes),
      mapBytes: sql<number>`(SELECT coalesce(sum(${maps.fileSize}), 0) FROM ${maps} WHERE ${eq(maps.userId, me)})`,
      imageBytes: sql<number>`(SELECT coalesce(sum(${images.size}), 0) FROM ${images} WHERE ${eq(images.userId, me)})`,
    })
    .from(sql`(SELECT 1)`)
    .get()
  const used: Record<UsageKey, number> = {
    articles: Number(row?.articles ?? 0),
    maps: Number(row?.maps ?? 0),
    notes: Number(row?.notes ?? 0),
    // In MB, one decimal
    storageMb: Math.round(((Number(row?.mapBytes ?? 0) + Number(row?.imageBytes ?? 0)) / MB) * 10) / 10,
  }
  return {
    plan: 'free',
    items: (Object.keys(FREE_PLAN) as UsageKey[]).map((key) => ({ key, label: USAGE_LABEL[key], used: used[key], limit: FREE_PLAN[key] })),
  }
}
