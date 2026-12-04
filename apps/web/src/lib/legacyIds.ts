// Old number ids → new ids (docs/plans/51 P4, P5). For 60 days after the move to database v2, what this browser kept with an old id
// (Saved, Recent, the notes connected on this device, the maps without their background, unsaved drafts) is translated once per user
// through POST /api/legacy-ids, then marked done; what does not resolve (deleted, or not the user's to read) is dropped. An old
// workspace address (`/workspace?panels=note:5`) is translated the same way when it is opened. Removed with the route (docs/plans/54)
import { LEGACY_KINDS, type LegacyIdsAnswer, type LegacyKind } from '@map/shared'
import { request } from './api/client'

/** An old id: a positive whole number (the new ones are UUIDs) */
export const isOldId = (id: string | undefined | null): id is string => !!id && /^[1-9]\d{0,14}$/.test(id)
const KINDS: readonly string[] = LEGACY_KINDS

/** The legacy key of a panel key (`note:5`), or null when it holds no old id of a kind the server knows */
export function oldKeyOf(panelKey: string): string | null {
  const [kind, id, ...rest] = panelKey.split(':')
  return rest.length === 0 && KINDS.includes(kind) && isOldId(id) ? `${kind}:${id}` : null
}

/** What the server answered: old key → new id */
export type Translation = Map<string, string>

/** Asks the server for the new ids of these keys (`note:5`), 100 at a time (legacyIdsRequest's most) */
export async function translateKeys(keys: Iterable<string>, ask = askServer): Promise<Translation> {
  const all = [...new Set(keys)]
  const out: Translation = new Map()
  for (let i = 0; i < all.length; i += 100) {
    const { ids } = await ask(all.slice(i, i + 100))
    for (const [key, id] of Object.entries(ids)) out.set(key, id)
  }
  return out
}

const askServer = (keys: string[]) => request<LegacyIdsAnswer>('/api/legacy-ids', { method: 'POST', json: { keys } })

/**
 * A panel key with its new id: the same key when it holds no old id, null when its old id did not resolve (the caller drops it)
 */
export function translatePanelKey(key: string, ids: Translation): string | null {
  const old = oldKeyOf(key)
  if (!old) return key
  const id = ids.get(old)
  return id ? `${old.split(':')[0]}:${id}` : null
}

/** An id of one kind with its new value: the same when it is not old, null when it did not resolve */
export function translateId(kind: LegacyKind, id: string, ids: Translation): string | null {
  return isOldId(id) ? (ids.get(`${kind}:${id}`) ?? null) : id
}

/* ─────────────── The browser's storage, once per user ─────────────── */

type Store = {
  /** The old keys it holds */
  keys: () => string[]
  /** Writes it back with the new ids */
  rewrite: (ids: Translation) => void
}

const readJson = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
const writeJson = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))

type Saved = { key: string; savedAt: string }
type Recent =
  | { key: string; kind: 'panels'; template: string; panels: string[]; at: number }
  | { key: string; kind: 'layout'; layoutId: string; at: number }

/** The stores that keep ids (each file that owns one: features/articles/save, features/recent, features/notes, features/board) */
export function legacyStores(userId: string): Store[] {
  const saved = 'map:saved'
  const recent = `map:recent:${userId}`
  const background = 'map.backgroundOff.v1'
  const notes = { article: 'map:article-notes', map: 'map:map-notes' } as const
  const draftPrefix = `map:draft:${userId}:`
  const drafts = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k): k is string => !!k?.startsWith(draftPrefix))
  // A draft's key names the resource (`notes`), whose panel type is the legacy kind (`note`)
  const draftKind = (resource: string) => resource.replace(/s$/, '')

  const list = <T>(key: string) => {
    const raw = readJson(key)
    return Array.isArray(raw) ? (raw as T[]) : []
  }
  const record = (key: string) => {
    const raw = readJson(key)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string[]>) : {}
  }

  return [
    {
      keys: () => list<Saved>(saved).flatMap((s) => oldKeyOf(s.key) ?? []),
      rewrite: (ids) => writeJson(saved, list<Saved>(saved).flatMap((s) => { const key = translatePanelKey(s.key, ids); return key ? [{ ...s, key }] : [] })),
    },
    {
      keys: () => list<Recent>(recent).flatMap((e) => (e.kind === 'layout' ? (isOldId(e.layoutId) ? [`layout:${e.layoutId}`] : []) : e.panels.flatMap((p) => oldKeyOf(p) ?? []))),
      rewrite: (ids) =>
        writeJson(
          recent,
          list<Recent>(recent).flatMap((e): Recent[] => {
            if (e.kind === 'layout') {
              const layoutId = translateId('layout', e.layoutId, ids)
              return layoutId ? [{ ...e, key: `layout:${layoutId}`, layoutId }] : []
            }
            const panels = e.panels.map((p) => translatePanelKey(p, ids))
            if (panels.some((p) => p === null)) return []
            const keys = panels as string[]
            const key = keys.length === 1 ? keys[0] : `/workspace?layout=${e.template}&panels=${keys.map((k) => k.split(':').map(encodeURIComponent).join(':')).join(',')}`
            return [{ ...e, key, panels: keys }]
          }),
        ),
    },
    ...(['article', 'map'] as const).map(
      (kind): Store => ({
        keys: () => Object.entries(record(notes[kind])).flatMap(([owner, noteIds]) => [...(isOldId(owner) ? [`${kind}:${owner}`] : []), ...noteIds.filter(isOldId).map((n) => `note:${n}`)]),
        rewrite: (ids) => {
          const out: Record<string, string[]> = {}
          for (const [owner, noteIds] of Object.entries(record(notes[kind]))) {
            const id = translateId(kind, owner, ids)
            const kept = noteIds.flatMap((n) => translateId('note', n, ids) ?? [])
            if (id && kept.length) out[id] = [...(out[id] ?? []), ...kept]
          }
          writeJson(notes[kind], out)
        },
      }),
    ),
    {
      keys: () => list<string>(background).filter(isOldId).map((id) => `map:${id}`),
      rewrite: (ids) => writeJson(background, list<string>(background).flatMap((id) => translateId('map', id, ids) ?? [])),
    },
    {
      keys: () =>
        drafts().flatMap((key) => {
          const [resource, id] = key.slice(draftPrefix.length).split(':')
          const old = `${draftKind(resource)}:${id}`
          return KINDS.includes(draftKind(resource)) && isOldId(id) ? [old] : []
        }),
      rewrite: (ids) => {
        for (const key of drafts()) {
          const [resource, id] = key.slice(draftPrefix.length).split(':')
          if (!KINDS.includes(draftKind(resource)) || !isOldId(id)) continue
          const value = localStorage.getItem(key)
          localStorage.removeItem(key)
          const next = ids.get(`${draftKind(resource)}:${id}`)
          if (next && value !== null) localStorage.setItem(`${draftPrefix}${resource}:${next}`, value)
        }
      },
    },
  ]
}

const doneKey = (userId: string) => `map:legacy-ids-done:${userId}`

/** Whether this user's storage still needs the translation (false without storage) */
export function needsLegacyStorage(userId: string): boolean {
  try {
    return localStorage.getItem(doneKey(userId)) === null
  } catch {
    return false
  }
}

/**
 * Translates this user's storage once: every store's old keys in one or a few requests, then each store written back and the user
 * marked done. A failure leaves it all as it was, to be tried again on the next visit
 */
export async function translateLegacyStorage(userId: string, ask = askServer): Promise<void> {
  const stores = legacyStores(userId)
  const keys = stores.flatMap((s) => s.keys())
  const ids = keys.length ? await translateKeys(keys, ask) : new Map<string, string>()
  if (keys.length) stores.forEach((s) => s.rewrite(ids))
  localStorage.setItem(doneKey(userId), new Date().toISOString())
}
