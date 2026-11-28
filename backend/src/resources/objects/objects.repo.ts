import { EXPLORABLE, type ExplorableName, type ProfileObject } from '@map/shared'
import { inArray, sql } from 'drizzle-orm'
import { userId, type Ctx } from '../../lib/crud'
import { cardPart, readCards, tableOf } from './cards'

/**
 * The cards of these objects (the profile's Saved tab, docs/plans/42: the keys a page of the saved list names), in their order. Only the
 * ones the caller may still read and that are not in the Trash: a deleted or private one is left out (the app then forgets it). One read:
 * each table's part by primary key
 */
export async function objectsBatch(ctx: Ctx, keys: { type: ExplorableName; id: number }[]): Promise<ProfileObject[]> {
  const me = userId(ctx)
  const parts = EXPLORABLE.flatMap((name) => {
    const ids = keys.filter((k) => k.type === name).map((k) => k.id)
    return ids.length ? [cardPart(name, me, { where: sql` AND ${inArray(tableOf(name).id, ids)}` })] : []
  })
  const found = new Map((await readCards(ctx, me, parts)).map(({ card }) => [`${card.type}:${card.id}`, card]))
  return keys.flatMap((k) => found.get(`${k.type}:${k.id}`) ?? [])
}
