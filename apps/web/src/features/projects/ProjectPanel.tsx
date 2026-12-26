import { useEffect } from 'react'
import NewItemEditor from '../../components/ui/resource/NewItemEditor'
import ResourceItemGate from '../../components/ui/resource/ResourceItemGate'
import { dropFocus, isNewId } from '../../lib/resource/newItem'
import DashboardPage from '../../pages/Dashboard/DashboardPage'
import { resourceByName } from '../../resources/registry'
import type { PanelProps } from '../workspace/types'

/**
 * A project's panel (resources.config.ts): the Dashboard, showing that project (a project has no page of its own). With the id `new`
 * (the sidebar's "+") it is the generic page of an item that is made when something is typed.
 */
export default function ProjectPanel({ id }: PanelProps) {
  const resource = resourceByName('projects')!
  useEffect(() => {
    if (id) dropFocus(resource.name, id)
  }, [resource.name, id])
  if (!id) return <p className="p-4 text-body text-fg-muted">Not found.</p>
  if (isNewId(id)) return <NewItemEditor resource={resource} />
  return (
    // (down over the page's padding at its foot, PanelPage: the background reaches the bottom)
    <div className="-mb-20 min-h-full">
      <ResourceItemGate key={id} resource={resource} id={id}>
        {(item) => <DashboardPage project={{ resource, item }} />}
      </ResourceItemGate>
    </div>
  )
}
