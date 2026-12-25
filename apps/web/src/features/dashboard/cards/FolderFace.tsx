import { useDndContext } from '@dnd-kit/core'
import { useLayoutEffect, useRef } from 'react'
import { FolderOpenIcon, AddImageIcon, AddIcon } from '../../../components/ui/icons/icons'
import type { Entry } from '../../../lib/resource/reorder'
import { parentOf } from '../../../lib/resource/parent'
import { resourceByPanelType } from '../../../resources/registry'
import { useHeldKey } from '../../drag/held'
import { objectOf, useObjectDrag } from '../../drag/objectDrag'
import MiniFace, { MINI_H, miniWidth } from './MiniFace'

/** How many items a folder card shows */
export const FOLDER_TILES = 4

/**
 * One item of a folder card: its card as a small drawing (MiniFace). It drags like every card (the item, not the
 * folder it is in: the innermost draggable takes the press); a click on it is the folder's
 */
function Tile({ entry, still }: { entry: Entry; /** It does not drag (someone else's) */ still: boolean }) {
  const { resource, item } = entry
  const id = String(item.id)
  const title = resource.ui.row.title(item)
  const look = resource.ui.card ?? 'plain'
  const { setNodeRef, listeners, attributes, isDragging } = useObjectDrag({
    id: `folder-tile:${resource.name}:${id}`,
    label: title,
    panel: resource.surfaces.panel ? { type: resource.panelType, id } : undefined,
    object: {
      objectId: id,
      kind: resource.panelType,
      icon: resource.ui.icon,
      source: 'pane',
      parent: resource.parents?.length ? (parentOf(item) ?? { type: null, id: null }) : undefined,
      pinned: item.pinned === true,
    },
    disabled: still,
  })
  const held = useHeldKey(`${resource.panelType}:${id}`)
  return (
    <div
      ref={setNodeRef}
      {...(still ? {} : { ...listeners, ...attributes })}
      role="group"
      aria-label={title}
      title={title}
      data-tile-key={`${resource.name}:${id}`}
      className={`relative transition-opacity ${still ? '' : 'cursor-grab active:cursor-grabbing'} ${isDragging || held ? 'opacity-40' : ''}`}
      style={{ width: miniWidth(look), height: MINI_H }}
    >
      <MiniFace resource={resource} item={item} title={title} />
    </div>
  )
}

/** The dashed tile with a +: where a draft card made from this folder will land (the draft's lines are drawn to it: data-folder-draft-square), or, with a
 *  `look`, where the item dragged over the folder would, in that card's small size */
function DraftTile({ look }: { look?: string }) {
  return (
    <div data-tile-key={look ? 'drop' : 'draft'} data-folder-draft-square={look ? undefined : true} aria-hidden className="flex items-center justify-center border-2 border-dashed border-drop bg-drop/10" style={{ width: miniWidth(look ?? 'plain'), height: MINI_H }}>
      <AddIcon className="size-5 text-drop" />
    </div>
  )
}

/**
 * Inside a folder card (its name is the card's, floating on its corner): its items as small drawings of their cards: none, one dashed square (drop
 * objects here); one, in the middle; two, side by side; three, two above one centred (all the same size); four or more
 * (the first four): a 2×2 grid. `pending`: a draft card is being made from it: its dashed tile comes first, among the items. While an item is dragged over it (`dropping`), a dashed tile shows after its cards, where it would go.
 */
type Props = { contents: Entry[]; dropping?: boolean; /** The panel type of what was let go into it and is still falling in: its dashed tile stays */ landing?: string; pending?: boolean; /** Someone else's folder (Explore): no "Drop objects here" */ readOnly?: boolean }

/** How long a tile takes to go to its new place and size, or to appear (ms) */
const MOVE_MS = 320

export default function FolderFace({ contents, dropping: over = false, landing, pending = false, readOnly = false }: Props) {
  // One of its own items dragged over it is no drop into it
  const { active } = useDndContext()
  const dragged = objectOf(active?.data.current)
  const dropping = landing !== undefined || (over && !contents.some((entry) => entry.resource.panelType === dragged?.kind && String(entry.item.id) === dragged.objectId))
  // The dragged item's dashed tile goes where a drop puts it, so the others show how they will be arranged: at the folder's end (a pinned
  // item: after the pinned ones). It is always one of the four shown
  const items: (Entry | 'draft')[] = [...(pending ? (['draft'] as const) : []), ...contents]
  const others = items.slice(0, dropping ? FOLDER_TILES - 1 : FOLDER_TILES)
  const at = dragged?.pinned ? others.filter((entry) => typeof entry !== 'string' && entry.item.pinned === true).length : others.length
  const shown: (Entry | 'draft' | 'drop')[] = dropping ? [...others.slice(0, at), 'drop', ...others.slice(at)] : others
  const n = shown.length
  const dropLook = resourceByPanelType(dragged?.kind ?? landing)?.ui.card ?? 'plain'
  const keyOf = (entry: Entry | 'draft' | 'drop') => (typeof entry === 'string' ? entry : `${entry.resource.name}:${entry.item.id}`)

  // A tile that changes place or size (the count changed, a tile came or went) glides there from where it was (FLIP, measured from
  // the grid's own corner so the card moving doesn't count); one that is new grows in
  const grid = useRef<HTMLDivElement>(null)
  const before = useRef<Map<string, DOMRect> | null>(null)
  const signature = shown.map(keyOf).join('|')
  useLayoutEffect(() => {
    const box = grid.current
    if (!box) {
      before.current = null
      return
    }
    const origin = box.getBoundingClientRect()
    const next = new Map<string, DOMRect>()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // A dashed tile goes and a tile comes in its place (the draft was made and its card has flown onto it, or the item was dropped): it only fades in, no pop
    const handedOver = ['draft', 'drop'].some((key) => before.current?.has(key) && !box.querySelector(`[data-tile-key="${key}"]`))
    box.querySelectorAll<HTMLElement>('[data-tile-key]').forEach((tile) => {
      const r = tile.getBoundingClientRect()
      const rel = new DOMRect(r.left - origin.left, r.top - origin.top, r.width, r.height)
      next.set(tile.dataset.tileKey!, rel)
      const old = before.current?.get(tile.dataset.tileKey!)
      if (reduced || !before.current) return
      if (old) {
        if (Math.abs(old.x - rel.x) + Math.abs(old.y - rel.y) + Math.abs(old.width - rel.width) + Math.abs(old.height - rel.height) < 1) return
        tile.animate(
          [{ transformOrigin: 'top left', transform: `translate(${old.x - rel.x}px, ${old.y - rel.y}px) scale(${old.width / rel.width}, ${old.height / rel.height})` }, { transformOrigin: 'top left', transform: 'none' }],
          { duration: MOVE_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        )
      } else if (handedOver) {
        tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
      } else {
        tile.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }], { duration: MOVE_MS, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.1)' })
      }
    })
    before.current = next
  }, [signature])

  return (
    <>
      {readOnly && n === 0 && (
        <div data-card-body className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center text-small text-[#d4c4a0]/80">
          <FolderOpenIcon aria-hidden className="size-8" />
          Open to see what is inside
        </div>
      )}
      {!readOnly && n === 0 && (
        <div data-card-body className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 border-2 border-dashed border-[#c6b38c]/45 text-center text-small text-[#d4c4a0]/80">
          <AddImageIcon aria-hidden className="size-6" />
          Drop objects here
        </div>
      )}
      {n > 0 && (
        // Close together, two to a row at most (three: two above one in the middle)
        <div ref={grid} data-card-body className="flex min-h-0 w-full max-w-[222px] flex-1 flex-wrap content-center justify-center gap-1.5 self-center">
          {shown.map((entry) =>
            entry === 'draft' ? <DraftTile key="draft" /> : entry === 'drop' ? <DraftTile key="drop" look={dropLook} /> : <Tile key={keyOf(entry)} entry={entry} still={readOnly} />,
          )}
        </div>
      )}
    </>
  )
}
