import { useState, type ReactNode } from 'react'
import { AddIcon } from '../icons/icons'
import { useResourceList } from '../../../lib/resource/hooks'
import ItemCard from '../../../features/dashboard/ItemCard'
import type { AnyResource } from '../../../resources/types'
import Button from '../buttons/Button'
import ResourceCreateDialog from './ResourceCreateDialog'
import ResourceList from './ResourceList'

type Props = {
  resource: AnyResource
  /** The line under the title */
  description?: ReactNode
  /** A click on a card (the notes open their modal) */
  onOpenItem: (id: string) => void
}

/**
 * A resource's list page (surfaces.page): every item, a page at a time, as the Dashboard's cards (draggable, with their ⋯ menu), and a button to create
 * one. Also a workspace panel (src/panels.ts), so it renders no <main>.
 */
export default function ResourcePage({ resource, description, onOpenItem }: Props) {
  const list = useResourceList(resource)
  const [creating, setCreating] = useState(false)

  return (
    <div className="mx-auto flex max-w-[60rem] flex-col gap-6 px-4 pt-8 pb-24">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-title">{resource.ui.plural}</h1>
          {description && <p className="text-body text-fg-muted">{description}</p>}
        </div>
        <Button icon={AddIcon} onClick={() => setCreating(true)}>
          New {resource.ui.label.toLowerCase()}
        </Button>
      </div>
      <ResourceList
        list={list}
        keyOf={(item) => item.id}
        empty={<p className="text-body text-fg-muted">No {resource.ui.plural.toLowerCase()} yet. Create one with the button above.</p>}
        className="flex flex-wrap gap-lg"
        // (its own drag ids: the Dashboard may be open in a pane beside, with the same items)
        renderItem={(item) => <ItemCard resource={resource} item={item} scope="list-page" onOpen={() => onOpenItem(String(item.id))} />}
      />
      {creating && <ResourceCreateDialog resource={resource} onClose={() => setCreating(false)} />}
    </div>
  )
}
