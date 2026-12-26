import { useSelectedProject } from '../../../features/projects/selectedProject'
import { authClient } from '../../../lib/auth-client'
import { useResourceList } from '../../../lib/resource/hooks'
import type { AnyResource } from '../../../resources/types'
import Button from '../../ui/buttons/Button'
import { SIDEBAR_GOLD } from './goldIcon'
import IconSlot from '../../ui/icons/IconSlot'
import { SIDEBAR_ROW, TREE_ROW_LOOK } from '../../ui/rowStyles'

/** The Projects label's dropdown: the user's projects; the chosen one is the Dashboard's, and its objects are the section's rows */
export default function ProjectPicker({ resource, onPick }: { resource: AnyResource; onPick: () => void }) {
  const list = useResourceList(resource)
  const { data: session } = authClient.useSession()
  const [selectedKey, select] = useSelectedProject(session?.user.id)
  const items = list.items as (Record<string, unknown> & { id: string })[]
  const selected = items.find((i) => `${resource.name}:${i.id}` === selectedKey) ?? items[0]
  return (
    <div role="group" aria-label="Choose a project" className="mb-(--divider-gap) flex flex-col border-b border-line ps-3 pb-(--divider-gap)">
      {items.map((item) => (
        // Sidebar rows, like the objects' below them; the chosen one looks like the current page
        <div key={item.id} className={`${TREE_ROW_LOOK} mt-sm w-full`}>
          <button
            type="button"
            aria-current={item === selected ? 'page' : undefined}
            onClick={() => {
              select(`${resource.name}:${item.id}`)
              onPick()
            }}
            className={`${SIDEBAR_ROW} w-full justify-start overflow-hidden ${item === selected ? SIDEBAR_GOLD : 'text-fg-muted'}`}
          >
            <IconSlot icon={resource.ui.icon} />
            <span className="truncate">{resource.ui.row.title(item)}</span>
          </button>
        </div>
      ))}
      {list.hasMore && (
        <Button variant="underline" onClick={list.loadMore} className="self-start">
          Load more
        </Button>
      )}
    </div>
  )
}
