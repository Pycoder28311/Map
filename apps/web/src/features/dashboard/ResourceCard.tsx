import { parentOf } from '../../lib/resource/parent'
import type { TreeMenuGroup } from '../../components/ui/tree/types'
import type { AnyResource } from '../../resources/types'
import { useDroppable } from '@dnd-kit/core'
import { useHeldKey, useLanding } from '../drag/held'
import { useObjectDrag } from '../drag/objectDrag'
import { useObjectDrop } from '../drag/objectDrop'
import { PLACE_ZONE, placeDropData, type PlaceTarget, type PlaceValue } from '../drag/placeDrop'
import { useState } from 'react'
import { useOpenLayout } from '../objects/ListRows'
import { single } from '../workspace/layout'
import { PublicIcon } from '../../components/ui/icons/icons'
import Modal from '../../components/ui/overlays/Modal'
import type { Entry } from '../../lib/resource/reorder'
import CardFace from './cards/cardFaces'
import CardMenu, { PinMark, ZoomButton } from './cards/CardMenu'
import MapPreview from './cards/MapPreview'

type Props = {
  resource: AnyResource
  item: Record<string, unknown> & { id: string; createdAt?: string }
  /** The ⋯ menu's groups (useResourceMenu().menuOf) */
  menu: TreeMenuGroup[]
  onOpen: () => void
  /** Its place in its row: a drop on its left half goes before it, on its right half after it (none: no drops) */
  place?: PlaceTarget
  /** A folder's first items (its tiles) */
  contents?: Entry[]
  /** A draft card is being made from this folder (its dashed tile shows) */
  pending?: boolean
  /** A second card of an item already on the page (Recent): its drag id is its own */
  scope?: string
  /** A note whose section is closed: only its top, drawn that short, and its ⋯ opens without the folding */
  closed?: boolean
}

/**
 * An item of a resource as a Dashboard card, in its resource's look (ui.card): `plain`, like a comment: a square paper card, its title and date on top, its preview quoted below
 * behind a thin bar, fading out where it's cut; `image`, a picture on top (a placeholder made from its id: the list has no images), its
 * title, date and two lines; `map`, its preview filling the card, its title in a narrower box hanging below it, centred on its bottom edge. Drags like every card (onto
 * pane edges, the Trash…), opens on a click; its ⋯ is a part of the object (cards/CardMenu.tsx), and so is a map's zoom button.
 */
export default function ResourceCard({ resource, item, menu, onOpen, place, contents, pending, scope = '', closed }: Props) {
  const id = String(item.id)
  const title = resource.ui.row.title(item)
  const Icon = resource.ui.icon
  const { setNodeRef, listeners, attributes, isDragging } = useObjectDrag({
    id: `dash-card${scope}:${resource.name}:${id}`,
    label: title,
    panel: resource.surfaces.panel ? { type: resource.panelType, id } : undefined,
    object: {
      objectId: id,
      kind: resource.panelType,
      icon: Icon,
      source: 'pane',
      parent: resource.parents?.length ? (parentOf(item) ?? { type: null, id: null }) : undefined,
      pinned: item.pinned === true,
    },
  })
  // Let go into a new parent, it stays faded until the dragged copy has fallen in
  const held = useHeldKey(`${resource.panelType}:${id}`)
  const { setNodeRef: setDropRef } = useDroppable({ id: `dash-card-drop${scope}:${resource.name}:${id}`, data: place && placeDropData(place), disabled: !place })
  // Where a drop would land by it: a bar along its left (before) or right (after) edge, inside it (the card clips what sticks out)
  const { target } = useObjectDrop()
  const value = target?.zone === PLACE_ZONE ? (target.value as unknown as PlaceValue) : null
  const side = value?.mark === `${resource.name}:${id}` ? value.side : null
  // A folder with an item over its middle: it shows where it would go (the dashed square)
  const dropping = value?.side === 'into' && value.mark === `${resource.name}:${id}`
  const bar = (side === 'before' || side === 'after') && (
    <span aria-hidden className={`pointer-events-none absolute z-20 rounded-full bg-drop ${place?.stacked ? `inset-x-1 h-1 ${side === 'before' ? 'top-0.5' : 'bottom-0.5'}` : `inset-y-1 w-1 ${side === 'before' ? 'start-0.5' : 'end-0.5'}`}`} />
  )
  const { role: _role, ...dragAttributes } = attributes
  const look = resource.ui.card ?? 'plain'
  const [zoomed, setZoomed] = useState(false)
  const openLayout = useOpenLayout()
  // What was just let go into this folder card and is still falling in
  const landing = useLanding(`${resource.panelType}:${id}`)
  const box = `cursor-grab active:cursor-grabbing transition-[box-shadow,opacity] ${isDragging || held ? 'opacity-40' : ''}`
  const ref = (element: HTMLDivElement | null) => {
    setNodeRef(element)
    setDropRef(element)
  }
  const card = { ref, ...listeners, ...dragAttributes, 'data-card-id': id, 'data-card-kind': resource.panelType, onClick: onOpen }
  // Public (its owner's own card): anyone signed in can find it on Explore (docs/plans/41)
  const publicTag = item.visibility === 'public' && (
    <span
      title="Public: anyone signed in can find and read it"
      aria-label="Public"
      className="pointer-events-none absolute start-2 bottom-2 z-10 inline-flex size-6 items-center justify-center rounded-full bg-black/55 text-white/85"
    >
      <PublicIcon aria-hidden className="size-3.5" />
    </span>
  )
  const marks = (
    <>
      <CardMenu look={look} title={title} groups={menu} oldPaper={Boolean(resource.surfaces.modal)} closed={closed} />
      {look === 'map' && <ZoomButton title={title} onZoom={() => setZoomed(true)} />}
      {/* A folder's zoom: the folder as a page of its own */}
      {look === 'folder' && <ZoomButton look="folder" title={title} onZoom={() => openLayout(single({ type: resource.panelType, id }))} />}
      {resource.ui.row.pinned?.(item) && <PinMark look={look} />}
      {publicTag}
      {bar}
    </>
  )

  const face = <CardFace resource={resource} item={item} title={title} contents={contents} dropping={dropping} landing={landing} pending={pending} box={card} className={box} marks={marks} closed={closed} />
  if (look !== 'map') return face
  return (
    <>
      {face}
      <Modal open={zoomed} onClose={() => setZoomed(false)} title={title} size="lg">
        <MapPreview id={id} className="aspect-video w-full rounded-(--btn-radius)" />
      </Modal>
    </>
  )
}
