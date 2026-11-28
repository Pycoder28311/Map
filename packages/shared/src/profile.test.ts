import { describe, expect, it } from 'vitest'
import { exploreFilter } from './explore'
import { likeInput, likeQuery } from './likes'
import { OBJECTS_BATCH_MAX, objectsBatchQuery, parsePanelKey } from './profile'
import { sharedFilter } from './rights'
import { FREE_PLAN, usageLevel } from './usage'

describe('likes', () => {
  it('takes the explorable tables only, with a positive id', () => {
    expect(likeInput.parse({ objectType: 'articles', objectId: 3 })).toEqual({ objectType: 'articles', objectId: 3 })
    expect(likeInput.safeParse({ objectType: 'notes', objectId: 3 }).success).toBe(false)
    expect(likeInput.safeParse({ objectType: 'maps', objectId: 0 }).success).toBe(false)
    expect(likeQuery.parse({ objectType: 'maps', objectId: '7' })).toEqual({ objectType: 'maps', objectId: 7 })
  })
})

describe('profile lists', () => {
  it('reads panel keys of the tables a card can show', () => {
    expect(parsePanelKey('article:5')).toEqual({ type: 'articles', id: 5 })
    expect(parsePanelKey('map:12')).toEqual({ type: 'maps', id: 12 })
    expect(parsePanelKey('note:1')).toBeNull()
    expect(parsePanelKey('article:x')).toBeNull()
    expect(parsePanelKey('article:1:2')).toBeNull()
  })

  it('a batch: known keys once each, in their order; at most OBJECTS_BATCH_MAX', () => {
    expect(objectsBatchQuery.parse({ keys: 'map:7, article:5,note:2,map:7,,' }).keys).toEqual([
      { type: 'maps', id: 7 },
      { type: 'articles', id: 5 },
    ])
    const many = Array.from({ length: OBJECTS_BATCH_MAX + 1 }, (_, i) => `map:${i + 1}`).join(',')
    expect(objectsBatchQuery.safeParse({ keys: many }).success).toBe(false)
  })

  it('searches are trimmed and cut; empty is none; mine only when true', () => {
    expect(exploreFilter.parse({ q: '  x  ', mine: 'true' })).toEqual({ q: 'x', mine: true })
    expect(exploreFilter.parse({ q: '   ', mine: 'false' })).toEqual({})
    expect(sharedFilter.parse({ q: 'a'.repeat(300) }).q).toHaveLength(100)
  })
})

describe('usage', () => {
  it('a bar warns over 80 % and is full at the limit', () => {
    expect(usageLevel({ used: 0, limit: FREE_PLAN.maps })).toBe('ok')
    expect(usageLevel({ used: 16, limit: 20 })).toBe('ok')
    expect(usageLevel({ used: 17, limit: 20 })).toBe('warn')
    expect(usageLevel({ used: 20, limit: 20 })).toBe('full')
    expect(usageLevel({ used: 30, limit: 20 })).toBe('full')
  })
})
