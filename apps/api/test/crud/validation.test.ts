import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { defineResource } from '../../src/lib/crud'
import { projects } from '../fixtures/resources'
import { note, post, project } from '../fixtures/schema'
import { json, newUser } from './helpers'

describe('what clients may send', () => {
  it('only the schema fields: unknown, id and protected fields → 400', async () => {
    const u = await newUser('v')
    for (const body of [{ title: 'x', id: 'mine' }, { title: 'x', secret: 's' }, { title: 'x', createdAt: 1 }, { title: 'x', whatever: 1 }]) {
      const res = await u.post('/api/notes', body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await json<{ code: string }>(res)).code).toBe('VALIDATION_ERROR')
    }
    expect((await u.post('/api/notes', { title: '' })).status).toBe(400)
    expect((await u.post('/api/notes', { title: 'x'.repeat(121) })).status).toBe(400)
  })

  it('columns not listed in `columns` are never returned', async () => {
    const u = await newUser('v2')
    const n = await json(await u.post('/api/notes', { title: 'x' }))
    expect(Object.keys(n).sort()).toEqual(['body', 'createdAt', 'id', 'pinned', 'projectId', 'title', 'updatedAt'])
  })

  it('list parameters: unknown, undeclared sort/filter, bad limit or cursor → 400', async () => {
    const u = await newUser('v3')
    for (const q of ['whatever=1', 'sort=body', 'sort=secret', 'limit=0', 'limit=101', 'limit=abc', 'cursor=@@@', 'include=secret', 'pinned=maybe', 'projectId=x&pinned=true']) {
      expect((await u.fetch(`/api/notes?${q}`)).status, q).toBe(400)
    }
    for (const q of ['sort=title', 'sort=-title', 'sort=createdAt', 'pinned=true', 'projectId=null', 'limit=100']) {
      expect((await u.fetch(`/api/notes?${q}`)).status, q).toBe(200)
    }
  })

  it('form bodies and malformed JSON → 400 in the normal { code, message } shape', async () => {
    const u = await newUser('v6')
    const form = await u.fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'title=x' })
    expect(form.status).toBe(400)
    const bad = await u.fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json' })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('bodies over 100 KB → 413; ids longer than 64 → 404', async () => {
    const u = await newUser('v4')
    expect((await u.post('/api/notes', { title: 'x', body: 'y'.repeat(110_000) })).status).toBe(413)
    expect((await u.fetch(`/api/notes/${'a'.repeat(65)}`)).status).toBe(404)
  })

  it('database errors become clean answers with no SQL in them', async () => {
    const u = await newUser('v5')
    expect((await u.post('/api/tags', { name: 'same' })).status).toBe(201)
    const dup = await u.post('/api/tags', { name: 'same' })
    expect(dup.status).toBe(409)
    const text = await dup.text()
    expect(text).not.toMatch(/UNIQUE|constraint|tag_user_id|SQL/i)
  })
})

describe('defineResource refuses unsafe setups when the Worker starts', () => {
  const ok = { name: 'x', table: note, access: 'owner' as const, operations: ['list'] as const, columns: { id: note.id, title: note.title } }
  it('non-strict schemas, writable id/owner, foreign columns, scope mismatch', () => {
    const strict = z.object({ title: z.string() }).strict()
    expect(() => defineResource({ ...ok, create: z.object({ title: z.string() }), update: strict })).toThrow(/strict/)
    expect(() => defineResource({ ...ok, create: z.object({ userId: z.string() }).strict(), update: strict })).toThrow(/never be written/)
    expect(() => defineResource({ ...ok, create: z.object({ id: z.string() }).strict(), update: strict })).toThrow(/never be written/)
    expect(() => defineResource({ ...ok, create: strict, update: strict, columns: { id: note.id, title: post.title } })).toThrow(/not the table/)
    expect(() => defineResource({ ...ok, create: strict, update: strict, access: 'public-owner' })).toThrow(/listScope: 'all'/)
    expect(() => defineResource({ ...ok, create: strict, update: strict, access: 'nobody' as never })).toThrow(/unknown access/)
    expect(() => defineResource({ ...ok, create: strict, update: strict, columns: { title: note.title } as never })).toThrow(/include id/)
  })

  it('operations: required, at least one, known, no repeats; no config for a missing route', () => {
    const strict = z.object({ title: z.string() }).strict()
    const cfg = { ...ok, create: strict, update: strict }
    expect(() => defineResource({ ...cfg, operations: undefined as never })).toThrow(/operations is required/)
    expect(() => defineResource({ ...cfg, operations: [] })).toThrow(/operations is required/)
    expect(() => defineResource({ ...cfg, operations: ['list', 'children' as never] })).toThrow(/unknown operation "children"/)
    expect(() => defineResource({ ...cfg, operations: ['list', 'list'] })).toThrow(/twice/)
    expect(() => defineResource({ ...cfg, middleware: { remove: [] } })).toThrow(/middleware.remove/)
    expect(() => defineResource({ ...cfg, hooks: { beforeCreate: (_c, i) => i } })).toThrow(/hooks.beforeCreate/)
    expect(() => defineResource({ ...cfg, operations: ['list', 'create'], hooks: { beforeCreate: (_c, i) => i } })).not.toThrow()
  })

  it('ownerFromFilter needs a belongs-to link to the SAME user\'s rows', async () => {
    const { table, id, ownerId, ref } = await import('../../src/lib/crud/table')
    const { belongsTo } = await import('../../src/lib/crud')
    const { integer } = await import('drizzle-orm/sqlite-core')
    const t = table(
      'x_owned_filter',
      { id: id(), userId: ownerId(), projectId: ref('project_id', () => project.id, 'set null'), n: integer('n').notNull() },
      { owner: 'userId', lists: [{ filter: ['projectId'], sort: 'n', ownerFromFilter: true }] },
    )
    const s = z.object({ n: z.number() }).strict()
    const base = { name: 'x-owned', table: t, access: 'owner' as const, operations: ['list'] as const, create: s, update: s, columns: { id: t.id } }
    expect(() => defineResource(base)).toThrow(/ownerFromFilter/) // no relation on it
    expect(() => defineResource({ ...base, relations: { project: belongsTo(() => projects, { column: t.projectId, linkable: 'public' }) } })).toThrow(/ownerFromFilter/)
    expect(() => defineResource({ ...base, relations: { project: belongsTo(() => projects, { column: t.projectId, linkable: 'owner' }) } })).not.toThrow()
  })
})
