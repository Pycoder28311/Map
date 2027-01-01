import { useState, type ReactNode } from 'react'
import { AddIcon } from '../icons/icons'
import { useResourceList } from '../../../lib/resource/hooks'
import ItemCard from '../../../features/dashboard/ItemCard'
import NightBackdrop from '../../../features/dashboard/NightBackdrop'
import type { AnyResource } from '../../../resources/types'
import ListPage from '../../layout/ListPage'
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
    // The page is on the Dashboard's rocks, as dark as there. Where it is narrow (a phone, a narrow panel), the whole page also takes the
    // black shade of the Dashboard's sections
    <div className="@container relative isolate min-h-full">
      <NightBackdrop sky={false} dim={0.35} />
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden bg-black/25 @max-[40rem]:dark:block" />
      <div className="relative">
        <ListPage
          title={resource.ui.plural}
          icon={resource.ui.icon}
          description={description}
          action={
            <Button iconRight={AddIcon} className="shrink-0" aria-label={`New ${resource.ui.label.toLowerCase()}`} onClick={() => setCreating(true)}>
              New
            </Button>
          }
        >
          <ResourceList
            list={list}
            keyOf={(item) => item.id}
            empty={<p className="text-body text-fg-muted">No {resource.ui.plural.toLowerCase()} yet. Create one with the button above.</p>}
            // (where only one fits in a row, a note is as wide as the page)
            className="flex flex-wrap gap-lg @max-[33rem]:[&_[data-card-kind=note]]:w-full @max-[33rem]:[&>li]:w-full"
            // (its own drag ids: the Dashboard may be open in a pane beside, with the same items)
            renderItem={(item) => <ItemCard resource={resource} item={item} scope="list-page" onOpen={() => onOpenItem(String(item.id))} />}
          />
          {creating && <ResourceCreateDialog resource={resource} onClose={() => setCreating(false)} />}
        </ListPage>
      </div>
    </div>
  )
}
