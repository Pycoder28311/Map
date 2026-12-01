// listColumns (docs/crud.md): lists (and children included as a list) return only these columns; one row returns all.
// Example: notes-light, the test notes whose lists leave out the body (test/fixtures/resources.ts)
import { describe, expect, it } from 'vitest'
import { defineResource } from '../../src/lib/crud'
import { note } from '../fixtures/schema'
import { notesLight } from '../fixtures/resources'
import { json, newUser, type PageOf } from './helpers'

describe('listColumns', () => {
  it('a list leaves the other columns out; one row has them all', async () => {
    const u = await newUser('light')
    const made = await json<{ id: string }>(await u.post('/api/notes', { title: 'long', body: 'x'.repeat(2000) }))

    const list = await json<PageOf<Record<string, unknown>>>(await u.fetch('/api/notes-light'))
    expect(list.items).toHaveLength(1)
    expect(Object.keys(list.items[0]!).sort()).toEqual(['createdAt', 'id', 'projectId', 'title'])

    const one = await json<Record<string, unknown>>(await u.fetch(`/api/notes-light/${made.id}`))
    expect(one.body).toBe('x'.repeat(2000))
  })

  it('children included as a list leave them out too', async () => {
    const u = await newUser('light-include')
    const project = await json<{ id: string }>(await u.post('/api/projects', { name: `p-${crypto.randomUUID()}` }))
    await u.post('/api/notes', { title: 'child', body: 'secret-length text', projectId: project.id })
    const got = await json<{ lightNotes: Record<string, unknown>[]; notes: Record<string, unknown>[] }>(
      await u.fetch(`/api/projects/${project.id}?include=lightNotes,notes`),
    )
    expect(got.lightNotes[0]).not.toHaveProperty('body')
    expect(got.notes[0]).toHaveProperty('body') // the resource without listColumns: unchanged
  })

  it('paging works when the sort column is not a list column', async () => {
    const u = await newUser('light-sort')
    for (let i = 0; i < 3; i++) await u.post('/api/notes', { title: `n${i}` })
    const p1 = await json<PageOf<{ id: string }>>(await u.fetch('/api/notes-light?limit=2'))
    const p2 = await json<PageOf<{ id: string }>>(await u.fetch(`/api/notes-light?limit=2&cursor=${p1.nextCursor}`))
    expect(new Set([...p1.items, ...p2.items].map((n) => n.id)).size).toBe(3)
  })

  it('is checked when the resource is defined', () => {
    const base = { ...notesLight, cache: undefined, meta: undefined } as never as Parameters<typeof defineResource>[0]
    expect(() => defineResource({ ...base, listColumns: ['title'] } as never)).toThrow(/must include id/)
    expect(() => defineResource({ ...base, listColumns: ['id', 'secret'] } as never)).toThrow(/not one of columns/)
    expect(note.secret).toBeDefined() // a real column, but not one the resource returns
  })
})
