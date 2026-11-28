// The Saved tab (docs/plans/42): what is saved stays on this device (savedStore: panel keys, newest first); the server gives the cards of a
// page of them. A key whose object is gone or no longer readable is left out, and forgotten.
import { OBJECTS_BATCH_MAX, parsePanelKey, type Page, type ProfileObject } from '@map/shared'
import type { Saved } from '../articles/save/savedStore'

type Batch = (keys: string[], signal?: AbortSignal) => Promise<ProfileObject[]>

/**
 * One page of the saved list: the cards of the saved keys after `cursor` (the savedAt of the last key looked at: the list is newest first,
 * so it holds when keys are taken out meanwhile), matching `q` (in their titles) when given. Reads the keys a page at a time (a whole batch
 * at a time while searching), until the page is full or the keys end. `forget`: the keys the server gave nothing for
 */
export async function savedPage(
  saved: Saved[],
  { q, cursor, limit, signal }: { q?: string; cursor: string | null; limit: number; signal?: AbortSignal },
  batch: Batch,
  forget: (keys: string[]) => void,
): Promise<Page<ProfileObject>> {
  const keys = saved.filter((s) => parsePanelKey(s.key) && (cursor === null || s.savedAt < cursor))
  const search = q?.toLowerCase()
  const items: ProfileObject[] = []
  let at = 0
  let lastSeen: string | null = null
  while (at < keys.length && items.length < limit) {
    const chunk = keys.slice(at, at + (search ? OBJECTS_BATCH_MAX : limit - items.length))
    const cards = await batch(
      chunk.map((s) => s.key),
      signal,
    )
    const byKey = new Map(cards.map((c) => [`${c.type}:${c.id}`, c]))
    const gone: string[] = []
    for (const s of chunk) {
      const ref = parsePanelKey(s.key)!
      const card = byKey.get(`${ref.type}:${ref.id}`)
      at += 1
      lastSeen = s.savedAt
      if (!card) gone.push(s.key)
      else if (!search || card.title.toLowerCase().includes(search)) items.push(card)
      if (items.length === limit) break
    }
    if (gone.length) forget(gone)
  }
  return { items, nextCursor: at < keys.length && lastSeen !== null ? lastSeen : null }
}
