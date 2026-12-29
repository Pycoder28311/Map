import type { ExploreItem } from '@map/shared'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { resourceByName } from '../../resources/registry'
import CardFace from '../dashboard/cards/cardFaces'
import { FRAME } from '../dashboard/cards/mapFrame'
import { WOOD_VARS } from '../dashboard/cards/WoodPanel'
import Avatar from '../people/Avatar'
import { useWorkspace } from '../workspace/useWorkspace'

/** The box round one piece of information under a card */
const INFO = 'wood-chip flex h-9 items-center gap-2 px-3'

/**
 * One public object on the Explore page: the Dashboard's own card for its kind (the book for an article, the map in its frame, a folder,
 * a project's paper), without the owner's ⋯ menu, and under it who made it ("Yours" on the caller's own). A click opens it, read-only for
 * everyone but its people
 */
export default function ExploreCard({ item }: { item: ExploreItem }) {
  const workspace = useWorkspace()
  const resource = resourceByName(item.type)
  if (!resource) return null
  const title = item.title || resource.ui.untitled
  return (
    <li className="flex flex-col items-center gap-2">
      <Link
        to={workspace.hrefOf({ type: resource.panelType, id: String(item.id) })}
        aria-label={`${resource.ui.label}: ${title}, by ${item.owner.name}`}
        className="rounded-(--card-radius) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <CardFace resource={resource} item={{ id: item.id, title: item.title, preview: item.preview, createdAt: item.createdAt }} title={title} contents={[]} readOnly className="cursor-pointer" />
      </Link>
      {/* Each piece of information in a box of its own. (w-0 min-w-full: a long name is cut at the card's width, it never widens it) */}
      <div className="flex w-0 min-w-full items-center justify-center gap-3 text-body" style={{ ...WOOD_VARS, color: FRAME.paperLight } as CSSProperties}>
        <span className={`${INFO} min-w-0`}>
          <Avatar person={item.owner} size="size-6" />
          <span className="truncate">{item.owner.name}</span>
        </span>
        {item.mine && <span className={`${INFO} shrink-0`}>Yours</span>}
      </div>
    </li>
  )
}
