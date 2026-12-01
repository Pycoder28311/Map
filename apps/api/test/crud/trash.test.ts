// The Trash (table option `trash`, docs/crud.md): lists show the rows NOT in the Trash, ?archived=true shows the Trash,
// moving a row is a normal update, remove deletes for good. Example table: folder (test/fixtures/schema.ts)
import { describe, expect, it } from 'vitest'
import { json, newUser, type PageOf } from './helpers'

type Folder = { id: string; name: string; archived: boolean; projectId: string | null }

async function setup() {
  const me = await newUser()
  const make = async (name: string, projectId: string | null = null) =>
    json<Folder>(await me.post('/api/folders', { name, ...(projectId ? { projectId } : {}) }))
  return { me, make }
}

const names = (page: PageOf<Folder>) => page.items.map((f) => f.name).sort()

describe('trash', () => {
  it('lists only the rows not in the Trash, and the Trash with ?archived=true', async () => {
    const { me, make } = await setup()
    await make('kept')
    const gone = await make('gone')
    expect((await me.fetch(`/api/folders/${gone.id}`, { method: 'PATCH', json: { archived: true } })).status).toBe(200)

    expect(names(await json<PageOf<Folder>>(await me.fetch('/api/folders')))).toEqual(['kept'])
    expect(names(await json<PageOf<Folder>>(await me.fetch('/api/folders?archived=false')))).toEqual(['kept'])
    expect(names(await json<PageOf<Folder>>(await me.fetch('/api/folders?archived=true')))).toEqual(['gone'])
  })

  it('a row in the Trash can still be opened, restored and deleted for good by its owner', async () => {
    const { me, make } = await setup()
    const f = await make('back')
    await me.fetch(`/api/folders/${f.id}`, { method: 'PATCH', json: { archived: true } })
    expect(await json<Folder>(await me.fetch(`/api/folders/${f.id}`))).toMatchObject({ archived: true })

    await me.fetch(`/api/folders/${f.id}`, { method: 'PATCH', json: { archived: false } })
    expect(names(await json<PageOf<Folder>>(await me.fetch('/api/folders')))).toEqual(['back'])

    expect((await me.fetch(`/api/folders/${f.id}`, { method: 'DELETE' })).status).toBe(204)
    expect((await me.fetch(`/api/folders/${f.id}`)).status).toBe(404)
  })

  it('filtered lists respect the Trash too', async () => {
    const { me, make } = await setup()
    const project = await json<{ id: string }>(await me.post('/api/projects', { name: `p-${crypto.randomUUID()}` }))
    await make('in', project.id)
    const out = await make('out', project.id)
    await me.fetch(`/api/folders/${out.id}`, { method: 'PATCH', json: { archived: true } })
    expect(names(await json<PageOf<Folder>>(await me.fetch(`/api/folders?projectId=${project.id}`)))).toEqual(['in'])
    expect(names(await json<PageOf<Folder>>(await me.fetch(`/api/folders?projectId=${project.id}&archived=true`)))).toEqual(['out'])
  })

  it('included children leave out the ones in the Trash', async () => {
    const { me, make } = await setup()
    const project = await json<{ id: string }>(await me.post('/api/projects', { name: `p-${crypto.randomUUID()}` }))
    await make('child', project.id)
    const trashed = await make('trashed child', project.id)
    await me.fetch(`/api/folders/${trashed.id}`, { method: 'PATCH', json: { archived: true } })
    const got = await json<{ folders: Folder[] }>(await me.fetch(`/api/projects/${project.id}?include=folders`))
    expect(got.folders.map((f) => f.name)).toEqual(['child'])
  })

  it('refuses anything but true or false, and new rows start outside the Trash', async () => {
    const { me, make } = await setup()
    expect((await me.fetch('/api/folders?archived=maybe')).status).toBe(400)
    // archived can't be set on create (not in the create schema): a new row is never in the Trash
    expect((await me.post('/api/folders', { name: 'x', archived: true })).status).toBe(400)
    expect(await make('fresh')).toMatchObject({ archived: false })
  })

  it("never shows another user's Trash", async () => {
    const { me, make } = await setup()
    const f = await make('mine')
    await me.fetch(`/api/folders/${f.id}`, { method: 'PATCH', json: { archived: true } })
    const other = await newUser('other')
    expect((await json<PageOf<Folder>>(await other.fetch('/api/folders?archived=true'))).items).toEqual([])
    expect((await other.fetch(`/api/folders/${f.id}`, { method: 'PATCH', json: { archived: false } })).status).toBe(404)
  })
})
