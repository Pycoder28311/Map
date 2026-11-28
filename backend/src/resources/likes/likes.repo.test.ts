import { DATA, likeInput, likeQuery, objectsBatchQuery, rightsApply, type ExplorableName } from '@map/shared'
import { describe, expect, it } from 'vitest'
import * as schema from '../../db/schema'
import type { Ctx } from '../../lib/crud'
import { HttpError } from '../../lib/errors'
import { ownedRepo } from '../../lib/ownedRepo'
import { give, newUser as baseUser, sqlite } from '../../lib/ownedRepo.suite'
import { objectsBatch } from '../objects/objects.repo'
import { applyRights } from '../rights/rights.repo'
import { like, likeState, myLikes, unlike } from './likes.repo'

/** A user whose SOCIAL_WRITES limiter lets `allowed` writes through (as the binding does, per person) */
function newUser(name?: string, allowed = 1000): Ctx {
  const ctx = baseUser(name)
  let left = allowed
  return { ...ctx, env: { SOCIAL_WRITES: { limit: async () => ({ success: left-- > 0 }) } } as unknown as CloudflareBindings }
}

const repos = {
  articles: ownedRepo(schema.articles, DATA.articles),
  maps: ownedRepo(schema.maps, DATA.maps),
  projects: ownedRepo(schema.projects, DATA.projects),
  folders: ownedRepo(schema.folders, DATA.folders),
}

/** A row of the owner's; public unless asked */
async function make(owner: Ctx, type: ExplorableName, title: string, isPublic = true) {
  const table = DATA[type] as { input: { parse: (v: unknown) => unknown } }
  const id = (await repos[type].create(owner, table.input.parse({ title }) as never)).id as number
  if (isPublic) await setVisibility(owner, type, id, 'public')
  return id
}
const setVisibility = (owner: Ctx, type: ExplorableName, id: number, visibility: 'public' | 'private') =>
  applyRights(owner, rightsApply.parse({ objectType: type, objectId: id, visibility }))

const likeIt = (ctx: Ctx, objectType: ExplorableName, objectId: number) => like(ctx, likeInput.parse({ objectType, objectId }))
const state = (ctx: Ctx, objectType: ExplorableName, objectId: number) => likeState(ctx, likeQuery.parse({ objectType, objectId: String(objectId) }))
const liked = async (ctx: Ctx, q?: string, limit = 50) => (await myLikes(ctx, { limit, cursor: null }, q)).items.map((i) => i.title)

async function status(promise: Promise<unknown>): Promise<number | string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof HttpError) return error.status
    throw error
  }
  return 200
}

describe('likes', () => {
  it('a like twice is one row; unlike takes it back; the count is everyone\'s', async () => {
    const olga = newUser('Olga')
    const me = newUser('Me')
    const id = await make(olga, 'articles', 'L1 article')
    expect((await likeIt(me, 'articles', id)).created).toBe(true)
    const again = await likeIt(me, 'articles', id)
    expect(again.created).toBe(false)
    expect(await state(me, 'articles', id)).toEqual({ liked: true, count: 1 })
    // Its own creator may like it too
    await likeIt(olga, 'articles', id)
    expect(await state(olga, 'articles', id)).toEqual({ liked: true, count: 2 })
    await unlike(me, likeQuery.parse({ objectType: 'articles', objectId: String(id) }))
    await unlike(me, likeQuery.parse({ objectType: 'articles', objectId: String(id) }))
    expect(await state(me, 'articles', id)).toEqual({ liked: false, count: 1 })
  })

  it('cannot like or count what one cannot read (404); a collaborator can; rate limited', async () => {
    const olga = newUser('Olga')
    const me = newUser('Me')
    const hidden = await make(olga, 'maps', 'L2 private map', false)
    expect(await status(likeIt(me, 'maps', hidden))).toBe(404)
    expect(await status(state(me, 'maps', hidden))).toBe(404)
    expect(await status(likeIt(me, 'maps', 999999))).toBe(404)
    await give(olga, 'maps', hidden, me, 'reader')
    expect((await likeIt(me, 'maps', hidden)).created).toBe(true)
    const slow = newUser('Slow', 1)
    const pub = await make(olga, 'folders', 'L2 folder')
    await likeIt(slow, 'folders', pub)
    expect(await status(likeIt(slow, 'folders', pub))).toBe(429)
  })

  it('my likes: newest like first, a page at a time, searched; skips private and deleted objects', async () => {
    const olga = newUser('Olga')
    const me = newUser('Me')
    const a = await make(olga, 'articles', 'L3 alpha')
    const m = await make(olga, 'maps', 'L3 beta')
    const p = await make(olga, 'projects', 'L3 gamma')
    const f = await make(me, 'folders', 'L3 delta (mine)')
    for (const [type, id] of [['maps', m], ['articles', a], ['folders', f], ['projects', p]] as const) await likeIt(me, type, id)
    expect(await liked(me)).toEqual(['L3 gamma', 'L3 delta (mine)', 'L3 alpha', 'L3 beta'])
    expect(await liked(me, 'ALPHA')).toEqual(['L3 alpha'])
    const page1 = await myLikes(me, { limit: 3, cursor: null })
    expect(page1.items.map((i) => i.title)).toEqual(['L3 gamma', 'L3 delta (mine)', 'L3 alpha'])
    expect(page1.items[1]).toMatchObject({ type: 'folders', mine: true, owner: { name: 'Me' } })
    const page2 = await myLikes(me, { limit: 3, cursor: page1.nextCursor })
    expect(page2).toEqual({ items: [expect.objectContaining({ title: 'L3 beta', type: 'maps' })], nextCursor: null })

    // Made private: gone from the list, the like stays and comes back with it
    await setVisibility(olga, 'articles', a, 'private')
    expect(await liked(me)).toEqual(['L3 gamma', 'L3 delta (mine)', 'L3 beta'])
    await setVisibility(olga, 'articles', a, 'public')
    expect(await liked(me)).toContain('L3 alpha')
    // In the Trash: gone; deleted: its likes go with it
    await repos.projects.update(olga, p, DATA.projects.update.parse({ archived: true }) as never)
    expect(await liked(me)).not.toContain('L3 gamma')
    await repos.maps.remove(olga, m)
    expect(sqlite.prepare("SELECT count(*) AS n FROM likes WHERE object_type = 'maps' AND object_id = ?").all(m)[0]).toEqual({ n: 0 })
    expect(await liked(me)).toEqual(['L3 delta (mine)', 'L3 alpha'])
  })
})

describe('objects batch (the Saved tab)', () => {
  it('the readable ones, in the keys\' order; private, trashed and missing ones left out', async () => {
    const olga = newUser('Olga')
    const me = newUser('Me')
    const a = await make(olga, 'articles', 'B article')
    const m = await make(olga, 'maps', 'B map')
    const hidden = await make(olga, 'articles', 'B private', false)
    const mine = await make(me, 'folders', 'B my folder', false)
    const trashed = await make(olga, 'projects', 'B trashed')
    await repos.projects.update(olga, trashed, DATA.projects.update.parse({ archived: true }) as never)
    const keys = objectsBatchQuery.parse({ keys: `map:${m},article:${hidden},folder:${mine},article:${a},project:${trashed},map:999999` }).keys
    const cards = await objectsBatch(me, keys)
    expect(cards.map((c) => c.title)).toEqual(['B map', 'B my folder', 'B article'])
    expect(cards[1]).toEqual({ type: 'folders', id: mine, title: 'B my folder', preview: '', createdAt: expect.any(String), owner: { id: me.user!.id, name: 'Me', image: null }, mine: true })
    expect(await objectsBatch(me, [])).toEqual([])
  })
})
