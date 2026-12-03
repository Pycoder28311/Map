// POST /api/legacy-ids (docs/plans/49 P4): old number ids → new ones, only for rows the caller may read
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { give, json, make, patch, person, type Person } from './helpers'

let next = 1000
async function legacy(table: string, newId: string, owner: Person) {
  const old = ++next
  await env.DB.prepare('INSERT INTO legacy_id ("table", old_id, new_id, user_id) VALUES (?, ?, ?, ?)').bind(table, old, newId, owner.userId).run()
  return old
}
const lookup = async (p: Person, keys: string[]) => json<{ ids: Record<string, string> }>(await p.post('/api/legacy-ids', { keys }))

describe('legacy ids', () => {
  it('answers only rows the caller may read; anything else is left out like a key that never existed', async () => {
    const ann = await person()
    const bob = await person()
    const mine = await make(bob, 'notes', { title: 'mine' })
    const shared = await make(ann, 'articles', { title: 'shared', autolinkers: [] })
    const publicMap = await make(ann, 'maps', { title: 'public' })
    const privateFolder = await make(ann, 'folders', { title: 'private' })
    const layout = await make(ann, 'layouts', { panelA: 'dashboard' })
    await give(ann, 'articles', shared.id, bob, 'reader')
    await patch(ann, 'maps', publicMap.id, { visibility: 'public' })
    const keys = {
      mine: `note:${await legacy('notes', mine.id, bob)}`,
      shared: `article:${await legacy('articles', shared.id, ann)}`,
      publicMap: `map:${await legacy('maps', publicMap.id, ann)}`,
      privateFolder: `folder:${await legacy('folders', privateFolder.id, ann)}`,
      layout: `layout:${await legacy('layouts', layout.id, ann)}`,
    }
    expect((await lookup(bob, [...Object.values(keys), 'project:99999'])).ids).toEqual({
      [keys.mine]: mine.id,
      [keys.shared]: shared.id,
      [keys.publicMap]: publicMap.id,
    })
    expect((await lookup(ann, [keys.privateFolder, keys.layout])).ids).toEqual({ [keys.privateFolder]: privateFolder.id, [keys.layout]: layout.id })
    // a public row in the Trash is no one else's
    await patch(ann, 'maps', publicMap.id, { archived: true })
    expect((await lookup(bob, [keys.publicMap])).ids).toEqual({})
  })

  it('takes only old keys, at most 100, signed in', async () => {
    const ann = await person()
    expect((await ann.post('/api/legacy-ids', { keys: ['note:abc'] })).status).toBe(400)
    expect((await ann.post('/api/legacy-ids', { keys: ['user:5'] })).status).toBe(400)
    expect((await ann.post('/api/legacy-ids', { keys: [] })).status).toBe(400)
    expect((await ann.post('/api/legacy-ids', { keys: Array.from({ length: 101 }, (_, i) => `note:${i + 1}`) })).status).toBe(400)
    ann.cookies.clear()
    expect((await ann.post('/api/legacy-ids', { keys: ['note:1'] })).status).toBe(401)
  })
})
