// Notes attached to one thing (docs/plans/38): a map (or a node of it) or an article. The note keeps it (attachedMapId or
// attachedArticleId, and attachedNode: docs/plans/51); the notes of a thing are read from the one list of every live note (the API has
// no filter by what a note is attached to), and attaching, moving or detaching is one update of the note, which the lists on screen
// follow without reading again. Deleting the thing never changes its notes.
import { PAGE_SIZE_MAX } from '@map/shared'
import { useEffect, useMemo } from 'react'
import { localStore } from '../../lib/localStore'
import { actionsOf, useResourceList } from '../../lib/resource/hooks'
import { resourceByName } from '../../resources/registry'

export type Note = Record<string, unknown> & { id: string; attachedMapId?: string | null; attachedArticleId?: string | null; attachedNode?: number | null }

/** What a note is attached to: a map (with `node`: one of its nodes) or an article */
export type AttachTarget = { type: 'map'; id: string; node?: number | null } | { type: 'article'; id: string }

export const notesResource = () => resourceByName('notes')!

/** The note's fields that say it is attached to `target` (null: to nothing) */
export const attachFields = (target: AttachTarget | null) => ({
  attachedMapId: target?.type === 'map' ? target.id : null,
  attachedArticleId: target?.type === 'article' ? target.id : null,
  attachedNode: target?.type === 'map' ? (target.node ?? null) : null,
})

/** Whether the note is attached to anything */
export const isAttached = (note: Note) => !!(note.attachedMapId || note.attachedArticleId)

/** Whether the note is attached to the thing itself, whatever its node (a map's own notes and every node's) */
const isOn = (note: Note, target: { type: 'map' | 'article'; id: string }) =>
  (target.type === 'map' ? note.attachedMapId : note.attachedArticleId) === target.id

/** Whether the note is attached to exactly this (a map's own notes have no node) */
export const isAttachedTo = (note: Note, target: AttachTarget) => {
  const fields = attachFields(target)
  return (
    (note.attachedMapId ?? null) === fields.attachedMapId &&
    (note.attachedArticleId ?? null) === fields.attachedArticleId &&
    (note.attachedNode ?? null) === fields.attachedNode
  )
}

/** Attaches the note to `target` (it leaves wherever it was: one thing at a time), or to nothing */
export const attachNote = (noteId: string, target: AttachTarget | null) => actionsOf(notesResource()).update(noteId, attachFields(target) as never)

/** The notes attached to a map (its own and every node's) or to an article, from the list of every live note, when `enabled` */
export function useAttachedNotes(target: { type: 'map' | 'article'; id: string }, enabled = true) {
  const list = useResourceList(notesResource(), { limit: PAGE_SIZE_MAX, enabled })
  const items = useMemo(() => (list.items as Note[]).filter((note) => isOn(note, target)), [list.items, target.type, target.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return { ...list, items }
}

/** The notes of each node of a map (key: the node's id; the map's own under `null`) */
export function byNode(notes: Note[]): Map<number | null, Note[]> {
  const groups = new Map<number | null, Note[]>()
  for (const note of notes) {
    const node = note.attachedNode ?? null
    groups.set(node, [...(groups.get(node) ?? []), note])
  }
  return groups
}

/* ─────────────── Before the server kept them: connections on this device, moved once ─────────────── */

type Connections = Record<string, string[]>
const check = (raw: unknown): Connections => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Connections = {}
  for (const [owner, ids] of Object.entries(raw)) if (Array.isArray(ids)) out[owner] = ids.filter((id): id is string => typeof id === 'string')
  return out
}
// The keys the article's and the map's Notes used on this device (docs/plans/32 and the map's Notes button)
const LOCAL = { article: localStore<Connections>('map:article-notes', {}, check), map: localStore<Connections>('map:map-notes', {}, check) }

/** Notes this device connected to an article or a map before the server kept it: each attached there now (one update each), then forgotten here */
export async function moveLocalNotes(type: 'article' | 'map', id: string) {
  const store = LOCAL[type]
  const all = store.get()
  const ids = all[String(id)]
  if (!ids?.length) return
  const rest = { ...all }
  delete rest[String(id)]
  store.set(rest)
  // A note deleted since, or someone else's, just fails: nothing to move
  await Promise.allSettled(ids.map((noteId) => attachNote(noteId, type === 'map' ? { type, id, node: null } : { type, id })))
}

/** Runs moveLocalNotes once when the page of that article or map opens */
export function useMoveLocalNotes(type: 'article' | 'map', id: string) {
  useEffect(() => {
    void moveLocalNotes(type, id)
  }, [type, id])
}
