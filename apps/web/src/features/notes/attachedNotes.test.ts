import { describe, expect, it, vi } from 'vitest'

const update = vi.hoisted(() => vi.fn(async () => ({})))
// A localStorage in memory (before the stores read it)
const storage = vi.hoisted(() => {
  const data = new Map<string, string>()
  globalThis.localStorage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } as Storage
  return data
})
vi.mock('../../lib/resource/hooks', () => ({ actionsOf: () => ({ update }), useResourceList: vi.fn() }))
vi.mock('../../resources/registry', () => ({ resourceByName: () => ({ name: 'notes' }) }))

const { attachFields, byNode, isAttached, isAttachedTo, moveLocalNotes } = await import('./attachedNotes')
const { isNoteLinked, toggleNoteLink } = await import('../links/linkPick')

const MAP = 'b3f6a1c2-0000-4000-8000-000000000003'
const ART = 'a9f6a1c2-0000-4000-8000-000000000009'
const note = (id: string, map: string | null = null, node: number | null = null, article: string | null = null) => ({
  id,
  attachedMapId: map,
  attachedArticleId: article,
  attachedNode: node,
})
const none = { attachedMapId: null, attachedArticleId: null, attachedNode: null }

describe('notes attached to one thing (docs/plans/38, 51)', () => {
  it('says what a note is attached to: a map, one of its nodes, an article, or nothing', () => {
    expect(attachFields({ type: 'map', id: MAP, node: 7 })).toEqual({ attachedMapId: MAP, attachedArticleId: null, attachedNode: 7 })
    expect(attachFields({ type: 'map', id: MAP })).toEqual({ attachedMapId: MAP, attachedArticleId: null, attachedNode: null })
    expect(attachFields({ type: 'article', id: ART })).toEqual({ attachedMapId: null, attachedArticleId: ART, attachedNode: null })
    expect(attachFields(null)).toEqual(none)
    expect(isAttachedTo(note('1', MAP, 7), { type: 'map', id: MAP, node: 7 })).toBe(true)
    expect(isAttachedTo(note('1', MAP, 7), { type: 'map', id: MAP })).toBe(false)
    expect(isAttached(note('1'))).toBe(false)
    expect(isAttached(note('1', null, null, ART))).toBe(true)
  })

  it('groups a map\'s notes by node, the map\'s own under null', () => {
    const groups = byNode([note('1', MAP), note('2', MAP, 7), note('3', MAP, 7)])
    expect(groups.get(null)?.map((n) => n.id)).toEqual(['1'])
    expect(groups.get(7)?.map((n) => n.id)).toEqual(['2', '3'])
  })

  it('a note picked for a node is attached to it, and detached when it was that node\'s', async () => {
    expect(isNoteLinked(MAP, 7, note('1', MAP, 7))).toBe(true)
    await toggleNoteLink(MAP, 7, note('1', null, null, ART))
    expect(update).toHaveBeenLastCalledWith('1', { attachedMapId: MAP, attachedArticleId: null, attachedNode: 7 })
    await toggleNoteLink(MAP, 7, note('1', MAP, 7))
    expect(update).toHaveBeenLastCalledWith('1', none)
  })

  it('moves the notes this device connected before, once', async () => {
    update.mockClear()
    storage.set('map:article-notes', JSON.stringify({ [ART]: ['11', '12'], other: ['13'] }))
    await moveLocalNotes('article', ART)
    await moveLocalNotes('article', ART)
    expect(update.mock.calls).toEqual([
      ['11', { attachedMapId: null, attachedArticleId: ART, attachedNode: null }],
      ['12', { attachedMapId: null, attachedArticleId: ART, attachedNode: null }],
    ])
    expect(JSON.parse(storage.get('map:article-notes')!)).toEqual({ other: ['13'] })
  })
})
