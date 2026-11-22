import { act, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { crudClient } from '../src/lib/crud'
import { crudKeys } from '../src/lib/crud/keys'
import { request, ApiError } from '../src/lib/crud/request'
import { queryClient } from '../src/lib/query'
import { fakeApi } from './fake-api'
import { renderHookWithProviders } from './render'

type Note = { id: string; title: string; done?: boolean; projectId?: string | null }
type Tag = { id: string; name: string }
const notes = crudClient<Note, { title: string }, Partial<Note> & { tagIds?: string[] }, { projectId?: string | null; done?: boolean }, { tags: Tag[] }>('notes', {
  invalidates: ['projects'],
})
const projects = crudClient<{ id: string; name: string }, { name: string }, { name?: string }, Record<never, never>, Record<never, never>, { notes: Note }>('projects')
const announcements = crudClient<{ id: string; title: string }>('announcements', { admin: true })

describe('request', () => {
  it('sends JSON with the session cookie, returns JSON, 204 → undefined', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A' }])
    expect(await request('GET', '/api/notes/a')).toEqual({ id: 'a', title: 'A' })
    expect(api.calls[0]!.credentials).toBe('include')
    expect(await request('DELETE', '/api/notes/a')).toBeUndefined()
  })
  it('turns { code, message } into ApiError; a network failure into NETWORK_ERROR', async () => {
    fakeApi()
    await expect(request('GET', '/api/notes/missing')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    const failing = async () => {
      throw new TypeError('offline')
    }
    globalThis.fetch = failing as typeof fetch
    await expect(request('GET', '/api/notes')).rejects.toBeInstanceOf(ApiError)
    await expect(request('GET', '/api/notes')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })
  it('only same-site /api/ paths', async () => {
    fakeApi()
    await expect(request('GET', 'https://evil.example/api/x')).rejects.toThrow(/not an \/api\/ path/)
    await expect(request('GET', '//evil.example/api/x')).rejects.toThrow()
  })
})

describe('crudClient', () => {
  it('refuses an invalid table name', () => {
    expect(() => crudClient('../users')).toThrow()
  })

  it('cache keys: admin and normal never share; every key starts with "crud"', () => {
    expect(crudKeys.all('api', 'x')).not.toEqual(crudKeys.all('admin', 'x'))
    expect(crudKeys.list('admin', 'x', {}, '')[0]).toBe('crud')
  })

  it('useList: filters, sort, include in the URL; pages flatten; Load more uses the cursor', async () => {
    const api = fakeApi()
    api.seed('notes', [
      { id: 'a', title: 'A', projectId: 'p' },
      { id: 'b', title: 'B', projectId: 'p' },
      { id: 'c', title: 'C', projectId: 'p' },
    ])
    const { result } = renderHookWithProviders(() => notes.useList({ projectId: 'p', sort: '-createdAt' }, { include: ['tags'] }))
    await waitFor(() => expect(result.current.rows.map((r) => r.id)).toEqual(['a', 'b']))
    expect(api.calls[0]!.query).toEqual({ projectId: 'p', sort: '-createdAt', include: 'tags' })
    expect(result.current.hasNextPage).toBe(true)
    await act(() => result.current.fetchNextPage())
    await waitFor(() => expect(result.current.rows.map((r) => r.id)).toEqual(['a', 'b', 'c']))
    expect(api.calls[1]!.query.cursor).toBe('b')
    expect(result.current.hasNextPage).toBe(false)
  })

  it('useList: null filter is sent as "null"; useItem encodes the id and sends include', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a/b', title: 'X' }])
    const list = renderHookWithProviders(() => notes.useList({ projectId: null }))
    await waitFor(() => expect(list.result.current.isPending).toBe(false))
    expect(api.calls[0]!.query.projectId).toBe('null')
    const item = renderHookWithProviders(() => notes.useItem('a/b', { include: ['tags'] }))
    await waitFor(() => expect(item.result.current.data?.title).toBe('X'))
    expect(api.calls[1]!.url).toBe('/api/notes/a%2Fb?include=tags')
  })

  it('admin tables use /api/admin/<name>; children use /<id>/<relation>', async () => {
    const api = fakeApi()
    api.seed('admin:announcements', [{ id: 'n1', title: 'Hi' }])
    api.seed('notes', [{ id: 'k1', title: 'child', parentId: 'p1' }])
    const a = renderHookWithProviders(() => announcements.useList())
    await waitFor(() => expect(a.result.current.rows).toHaveLength(1))
    expect(api.calls[0]!.path).toBe('/api/admin/announcements')
    const c = renderHookWithProviders(() => projects.useChildren('p1', 'notes'))
    await waitFor(() => expect(c.result.current.rows.map((r) => r.id)).toEqual(['k1']))
    expect(api.calls[1]!.path).toBe('/api/projects/p1/notes')
  })

  it('create / update / remove: right method and URL; cache updated; lists and `invalidates` refreshed', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A' }])
    api.seed('projects', [{ id: 'p', name: 'P' }])
    const h = renderHookWithProviders(() => ({
      list: notes.useList(),
      projectList: projects.useList(),
      create: notes.useCreate(),
      update: notes.useUpdate(),
      remove: notes.useRemove(),
    }))
    await waitFor(() => expect(h.result.current.list.rows).toHaveLength(1))
    await waitFor(() => expect(h.result.current.projectList.rows).toHaveLength(1))
    const before = api.calls.length

    let created: Note | undefined
    await act(async () => {
      created = await h.result.current.create.mutateAsync({ title: 'New' })
    })
    expect(api.calls[before]).toMatchObject({ method: 'POST', path: '/api/notes', body: { title: 'New' } })
    expect(queryClient.getQueryData(crudKeys.itemWith('api', 'notes', created!.id, ''))).toEqual(created)
    await waitFor(() => expect(h.result.current.list.rows.map((r) => r.title)).toContain('New'))
    // the `invalidates` table was refreshed too
    expect(api.calls.slice(before).some((c) => c.method === 'GET' && c.path === '/api/projects')).toBe(true)

    await act(() => h.result.current.update.mutateAsync({ id: 'a', data: { title: 'A2' } }))
    expect(api.calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/api/notes/a', body: { title: 'A2' } })
    await waitFor(() => expect(h.result.current.list.rows.find((r) => r.id === 'a')?.title).toBe('A2'))

    await act(() => h.result.current.remove.mutateAsync('a'))
    expect(api.calls.find((c) => c.method === 'DELETE')!.path).toBe('/api/notes/a')
    await waitFor(() => expect(h.result.current.list.rows.find((r) => r.id === 'a')).toBeUndefined())
  })

  it('update refreshes copies cached with ?include=', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A' }])
    const h = renderHookWithProviders(() => ({ withTags: notes.useItem('a', { include: ['tags'] }), update: notes.useUpdate() }))
    await waitFor(() => expect(h.result.current.withTags.data?.title).toBe('A'))
    await act(() => h.result.current.update.mutateAsync({ id: 'a', data: { title: 'B' } }))
    await waitFor(() => expect(h.result.current.withTags.data?.title).toBe('B'))
    expect(api.calls.filter((c) => c.url === '/api/notes/a?include=tags')).toHaveLength(2)
  })

  it('optimistic update shows at once and a refusal restores the exact snapshot', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A', done: false }])
    const h = renderHookWithProviders(() => ({ list: notes.useList(), update: notes.useUpdate({ optimistic: true }) }))
    await waitFor(() => expect(h.result.current.list.rows).toHaveLength(1))
    const snapshot = queryClient.getQueryData(crudKeys.list('api', 'notes', {}, ''))

    const release = api.hold()
    api.fail((c) => c.method === 'PATCH', 403, 'FORBIDDEN')
    let done!: Promise<unknown>
    act(() => {
      done = h.result.current.update.mutateAsync({ id: 'a', data: { done: true, tagIds: ['t'] } }).catch((e) => e)
    })
    await waitFor(() => expect(h.result.current.list.rows[0]!.done).toBe(true))
    expect('tagIds' in h.result.current.list.rows[0]!).toBe(false) // input-only fields never enter the row
    release()
    expect(await done).toMatchObject({ code: 'FORBIDDEN' })
    await waitFor(() => expect(queryClient.getQueryData(crudKeys.list('api', 'notes', {}, ''))).toEqual(snapshot))
  })

  it('optimistic remove hides the row at once and brings it back on refusal', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A' }])
    const h = renderHookWithProviders(() => ({ list: notes.useList(), remove: notes.useRemove({ optimistic: true }) }))
    await waitFor(() => expect(h.result.current.list.rows).toHaveLength(1))
    const release = api.hold()
    api.fail((c) => c.method === 'DELETE', 409, 'HAS_RELATED_ITEMS')
    let done!: Promise<unknown>
    act(() => {
      done = h.result.current.remove.mutateAsync('a').catch((e) => e)
    })
    await waitFor(() => expect(h.result.current.list.rows).toHaveLength(0))
    release()
    await done
    await waitFor(() => expect(h.result.current.list.rows).toHaveLength(1))
  })

  it('prefetch fills the cache; invalidate refreshes', async () => {
    const api = fakeApi()
    api.seed('notes', [{ id: 'a', title: 'A' }])
    await notes.prefetch('a')
    expect(queryClient.getQueryData(crudKeys.itemWith('api', 'notes', 'a', ''))).toMatchObject({ title: 'A' })
    const h = renderHookWithProviders(() => notes.useItem('a'))
    expect(h.result.current.data?.title).toBe('A') // from the cache, no wait
    const n = api.calls.length
    await act(() => notes.invalidate('a'))
    expect(api.calls.length).toBe(n + 1)
  })
})
