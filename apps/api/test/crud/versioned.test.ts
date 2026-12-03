// Versioned updates (docs/crud.md): a change of the content makes a new version, written only over the version just read;
// baseVersion → 409 CONFLICT when the row has a newer one. Example table: doc (test/fixtures/schema.ts)
import { describe, expect, it } from 'vitest'
import { defineResource } from '../../src/lib/crud'
import { docs } from '../fixtures/resources'
import { json, newUser } from './helpers'

type Doc = { id: string; title: string; body: string; pinned: boolean; version: number; editedByMe: boolean }

async function setup() {
  const u = await newUser('versioned')
  const d = await json<Doc>(await u.post('/api/docs', { title: 'first' }))
  const patch = (body: Record<string, unknown>) => u.fetch(`/api/docs/${d.id}`, { method: 'PATCH', json: body })
  return { u, d, patch }
}

describe('versioned', () => {
  it('a new row starts at version 0', async () => {
    const { d } = await setup()
    expect(d).toMatchObject({ version: 0, editedByMe: false })
  })

  it('a change of the content makes a new version and says who saved', async () => {
    const { patch } = await setup()
    expect(await json<Doc>(await patch({ title: 'second' }))).toMatchObject({ title: 'second', version: 1, editedByMe: true })
    expect(await json<Doc>(await patch({ body: 'text' }))).toMatchObject({ version: 2 })
  })

  it('other fields, and saves that change nothing, keep the version', async () => {
    const { patch } = await setup()
    expect(await json<Doc>(await patch({ pinned: true }))).toMatchObject({ pinned: true, version: 0 })
    expect(await json<Doc>(await patch({ title: 'first' }))).toMatchObject({ version: 0 })
  })

  it('baseVersion: the current version saves; an older one is a 409 and writes nothing', async () => {
    const { u, d, patch } = await setup()
    expect((await patch({ title: 'mine', baseVersion: 0 })).status).toBe(200)
    const stale = await patch({ title: 'theirs', baseVersion: 0 })
    expect(stale.status).toBe(409)
    // the details say which version the row has now and who saved it (the page shows "Test User saved a newer version")
    expect(await json(stale)).toMatchObject({
      code: 'CONFLICT',
      details: [
        { path: 'version', message: '1' },
        { path: 'editedBy', message: 'Test User' },
      ],
    })
    expect(await json<Doc>(await u.fetch(`/api/docs/${d.id}`))).toMatchObject({ title: 'mine', version: 1 })
    // a stale base refuses even a change of a non-content field: the client's copy is outdated
    expect((await patch({ pinned: true, baseVersion: 0 })).status).toBe(409)
  })

  it("clients can't write the version or who saved", async () => {
    const { patch } = await setup()
    expect((await patch({ version: 99 })).status).toBe(400)
    expect((await patch({ editedBy: 'someone' })).status).toBe(400)
    expect((await patch({ baseVersion: -1 })).status).toBe(400)
  })

  it('is checked when the resource is defined', () => {
    const base = { ...docs, cache: undefined, meta: undefined } as never as Parameters<typeof defineResource>[0]
    expect(() => defineResource({ ...base, versioned: { column: 'editedBy', fields: ['body'] } } as never)).toThrow(/NOT NULL integer/)
    expect(() => defineResource({ ...base, versioned: { column: 'version', fields: ['createdAt'] } } as never)).toThrow(/not a field clients write/)
    expect(() => defineResource({ ...base, versioned: { column: 'version', fields: [] } } as never)).toThrow(/list the fields/)
    expect(() => defineResource({ ...base, versioned: { column: 'version', fields: ['title'], editedBy: 'createdAt' } } as never)).toThrow(/text column/)
    // a client-written field can never be the version
    expect(() => defineResource({ ...base, versioned: { column: 'pinned', fields: ['title'] } } as never)).toThrow(/set by the server/)
  })
})
