// A map's board file (routes/map-files.ts, docs/plans/49 §2): readers read, the owner and editors save over the version they had,
// only the owner branches and copies; every save is a new key and the old file is deleted
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { give, json, list, make, patch, person, remove, type Person, type Row } from './helpers'

const bytes = (...values: number[]) => new Uint8Array(values)
const save = (p: Person, id: string, base: number, body: Uint8Array) =>
  p.fetch(`/api/maps/${id}/file?baseVersion=${base}`, { method: 'PUT', body, headers: { 'content-type': 'application/octet-stream' } })
const keyOf = async (id: string) => (await env.DB.prepare('SELECT file_key FROM maps WHERE id = ?').bind(id).first<{ file_key: string | null }>())!.file_key
const files = async () => (await env.BOARDS.list({ prefix: 'boards/' })).objects.map((o) => o.key)

describe('map files', () => {
  it('a new map has none; a save over the current version makes the next one and replaces the old file', async () => {
    const ann = await person()
    const map = await make(ann, 'maps', { title: 'M' })
    expect(map).toMatchObject({ fileVersion: 0, fileSize: 0, savedAt: null })
    expect(map).not.toHaveProperty('fileKey')
    const empty = await ann.fetch(`/api/maps/${map.id}/file`)
    expect(empty.status).toBe(204)
    expect(empty.headers.get('X-File-Version')).toBe('0')

    expect(await json(await save(ann, map.id, 0, bytes(1, 2, 3)))).toMatchObject({ version: 1 })
    const firstKey = await keyOf(map.id)
    expect(await json(await save(ann, map.id, 1, bytes(4, 5)))).toMatchObject({ version: 2 })
    expect(await files()).not.toContain(firstKey)
    const got = await ann.fetch(`/api/maps/${map.id}/file`)
    expect(got.headers.get('X-File-Version')).toBe('2')
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes(4, 5))
    expect(await json(await ann.fetch(`/api/maps/${map.id}`))).toMatchObject({ fileVersion: 2, fileSize: 2 })

    // over an older version: 409 with the current one, and the new file is not kept
    const before = await files()
    const stale = await save(ann, map.id, 1, bytes(9))
    expect(stale.status).toBe(409)
    expect(await json(stale)).toMatchObject({ code: 'CONFLICT', details: [{ path: 'version', message: '2' }] })
    expect(await files()).toEqual(before)
  })

  it('readers read, editors save, others get 404; empty files are refused', async () => {
    const ann = await person()
    const reader = await person()
    const editor = await person()
    const stranger = await person()
    const map = await make(ann, 'maps', { title: 'M' })
    await save(ann, map.id, 0, bytes(1))
    await give(ann, 'maps', map.id, reader, 'reader')
    await give(ann, 'maps', map.id, editor, 'editor')
    expect((await reader.fetch(`/api/maps/${map.id}/file`)).status).toBe(200)
    expect((await save(reader, map.id, 1, bytes(2))).status).toBe(403)
    expect((await save(editor, map.id, 1, bytes(2))).status).toBe(200)
    expect((await stranger.fetch(`/api/maps/${map.id}/file`)).status).toBe(404)
    expect((await save(stranger, map.id, 2, bytes(3))).status).toBe(404)
    expect((await save(ann, map.id, 2, bytes())).status).toBe(400)
    expect((await ann.fetch(`/api/maps/not-an-id/file`)).status).toBe(400)
  })

  it('a branch: a new map with the open board, in the source group (the source becomes its root)', async () => {
    const ann = await person()
    const editor = await person()
    const source = await make(ann, 'maps', { title: 'S' })
    await save(ann, source.id, 0, bytes(1))
    await give(ann, 'maps', source.id, editor, 'editor')
    const form = (title: string) => {
      const f = new FormData()
      f.set('title', title)
      f.set('file', new File([bytes(7, 7)], 'board.bin'))
      return f
    }
    expect((await editor.fetch(`/api/maps/${source.id}/branches`, { method: 'POST', body: form('B') })).status).toBe(404)
    const res = await ann.fetch(`/api/maps/${source.id}/branches`, { method: 'POST', body: form('B') })
    expect(res.status).toBe(201)
    const { map, root } = await json<{ map: Row; root: Row | null }>(res)
    expect(map).toMatchObject({ title: 'B', branchOf: source.id, forkedFrom: source.id, forkedVersion: 1, fileVersion: 1, access: 'owner' })
    expect(map).not.toHaveProperty('fileKey')
    expect(root).toMatchObject({ id: source.id, branchOf: source.id })
    expect(new Uint8Array(await (await ann.fetch(`/api/maps/${map.id}/file`)).arrayBuffer())).toEqual(bytes(7, 7))
    // a branch of a branch stays in the first map's group
    const again = await json<{ map: Row; root: Row | null }>(await ann.fetch(`/api/maps/${map.id}/branches`, { method: 'POST', body: form('C') }))
    expect(again).toMatchObject({ map: { branchOf: source.id }, root: null })
    expect((await ann.fetch(`/api/maps/${source.id}/branches`, { method: 'POST', body: form('') })).status).toBe(400)
  })

  it("Duplicate's copy: another of the owner's maps' file, under a new key", async () => {
    const ann = await person()
    const bob = await person()
    const from = await make(ann, 'maps', { title: 'from' })
    const to = await make(ann, 'maps', { title: 'to' })
    const theirs = await make(bob, 'maps', { title: 'theirs' })
    expect((await ann.post(`/api/maps/${to.id}/file/copy`, { from: from.id })).status).toBe(204)
    await save(ann, from.id, 0, bytes(5, 6))
    expect(await json(await ann.post(`/api/maps/${to.id}/file/copy`, { from: from.id }))).toMatchObject({ version: 1 })
    expect(await keyOf(to.id)).not.toBe(await keyOf(from.id))
    expect(new Uint8Array(await (await ann.fetch(`/api/maps/${to.id}/file`)).arrayBuffer())).toEqual(bytes(5, 6))
    expect((await ann.post(`/api/maps/${to.id}/file/copy`, { from: theirs.id })).status).toBe(404)
    expect((await bob.post(`/api/maps/${theirs.id}/file/copy`, { from: from.id })).status).toBe(404)
  })

  it('a map deleted for good takes its file; the Trash keeps it', async () => {
    const ann = await person()
    const map = await make(ann, 'maps', { title: 'M' })
    await save(ann, map.id, 0, bytes(1))
    const key = (await keyOf(map.id))!
    await patch(ann, 'maps', map.id, { archived: true })
    expect(await files()).toContain(key)
    expect((await list(ann, 'maps', '?archived=true')).items.map((r) => r.id)).toEqual([map.id])
    expect((await remove(ann, 'maps', map.id)).status).toBe(204)
    expect(await files()).not.toContain(key)
  })
})
