import { beforeEach, describe, expect, it, vi } from 'vitest'

// A localStorage in memory (before the module reads it)
const data = vi.hoisted(() => {
  const data = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  } as Storage
  return data
})
vi.mock('./api/client', () => ({ request: vi.fn() }))

const { needsLegacyStorage, oldKeyOf, translateKeys, translateLegacyStorage, translatePanelKey } = await import('./legacyIds')

const N1 = '0b4e2f5c-0000-4000-8000-000000000001'
const A7 = '0b4e2f5c-0000-4000-8000-000000000007'
const M3 = '0b4e2f5c-0000-4000-8000-000000000003'
const L2 = '0b4e2f5c-0000-4000-8000-000000000002'
const KNOWN: Record<string, string> = { 'note:1': N1, 'article:7': A7, 'map:3': M3, 'layout:2': L2 }
const ask = vi.fn(async (keys: string[]) => ({ ids: Object.fromEntries(keys.flatMap((k) => (KNOWN[k] ? [[k, KNOWN[k]]] : []))) }))
const json = (key: string) => JSON.parse(data.get(key)!)

beforeEach(() => {
  data.clear()
  ask.mockClear()
})

describe('old keys', () => {
  it('are a kind the server knows and a whole number', () => {
    expect(oldKeyOf('note:5')).toBe('note:5')
    expect(oldKeyOf(`note:${N1}`)).toBeNull()
    expect(oldKeyOf('dashboard')).toBeNull()
    expect(oldKeyOf('notes:5')).toBeNull()
    expect(oldKeyOf('note:05')).toBeNull()
  })

  it('a panel key takes its new id, keeps a new one, and is dropped when it did not resolve', () => {
    const ids = new Map([['note:1', N1]])
    expect(translatePanelKey('note:1', ids)).toBe(`note:${N1}`)
    expect(translatePanelKey('dashboard', ids)).toBe('dashboard')
    expect(translatePanelKey('note:9', ids)).toBeNull()
  })

  it('asks 100 at a time, each key once', async () => {
    const keys = Array.from({ length: 150 }, (_, i) => `note:${i + 1}`)
    await translateKeys([...keys, 'note:1'], ask)
    expect(ask.mock.calls.map(([k]) => k.length)).toEqual([100, 50])
  })
})

describe('translateLegacyStorage', () => {
  it('rewrites every store with the new ids once, dropping what did not resolve', async () => {
    data.set('map:saved', JSON.stringify([{ key: 'note:1', savedAt: 'x' }, { key: 'note:9', savedAt: 'y' }, { key: 'dashboard', savedAt: 'z' }]))
    data.set(
      'map:recent:u',
      JSON.stringify([
        { key: 'article:7', kind: 'panels', template: '1', panels: ['article:7'], at: 1 },
        { key: '/workspace?layout=2-cols&panels=note:1,map:3', kind: 'panels', template: '2-cols', panels: ['note:1', 'map:3'], at: 2 },
        { key: 'note:8', kind: 'panels', template: '1', panels: ['note:8'], at: 3 },
        { key: 'layout:2', kind: 'layout', layoutId: '2', at: 4 },
      ]),
    )
    data.set('map:article-notes', JSON.stringify({ '7': ['1', '9'], '8': ['1'] }))
    data.set('map.backgroundOff.v1', JSON.stringify(['3', '4']))
    data.set('map:draft:u:notes:1', '{"d":1}')
    data.set('map:draft:u:notes:9', '{"d":9}')

    expect(needsLegacyStorage('u')).toBe(true)
    await translateLegacyStorage('u', ask)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(needsLegacyStorage('u')).toBe(false)

    expect(json('map:saved')).toEqual([{ key: `note:${N1}`, savedAt: 'x' }, { key: 'dashboard', savedAt: 'z' }])
    expect(json('map:recent:u')).toEqual([
      { key: `article:${A7}`, kind: 'panels', template: '1', panels: [`article:${A7}`], at: 1 },
      { key: `/workspace?layout=2-cols&panels=note:${N1},map:${M3}`, kind: 'panels', template: '2-cols', panels: [`note:${N1}`, `map:${M3}`], at: 2 },
      { key: `layout:${L2}`, kind: 'layout', layoutId: L2, at: 4 },
    ])
    expect(json('map:article-notes')).toEqual({ [A7]: [N1] })
    expect(json('map.backgroundOff.v1')).toEqual([M3])
    expect(data.get(`map:draft:u:notes:${N1}`)).toBe('{"d":1}')
    expect(data.has('map:draft:u:notes:1')).toBe(false)
    expect(data.has('map:draft:u:notes:9')).toBe(false)
  })

  it('asks nothing when nothing is old, and leaves everything as it was when the server fails', async () => {
    await translateLegacyStorage('u', ask)
    expect(ask).not.toHaveBeenCalled()
    data.clear()
    data.set('map:saved', JSON.stringify([{ key: 'note:1', savedAt: 'x' }]))
    await expect(translateLegacyStorage('u', async () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    expect(json('map:saved')).toEqual([{ key: 'note:1', savedAt: 'x' }])
    expect(needsLegacyStorage('u')).toBe(true)
  })
})
