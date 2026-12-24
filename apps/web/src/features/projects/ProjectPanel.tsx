import { useEffect } from 'react'
import projectSky from '../../assets/project-sky.jpg'
import NewItemEditor from '../../components/ui/resource/NewItemEditor'
import ResourceItemGate from '../../components/ui/resource/ResourceItemGate'
import { dropFocus, isNewId } from '../../lib/resource/newItem'
import { resourceByName } from '../../resources/registry'
import NightBackdrop from '../dashboard/NightBackdrop'
import type { PanelProps } from '../workspace/types'
import ProjectPage from './ProjectPage'

/**
 * A project's panel (resources.config.ts): its page (ProjectPage.tsx) once the item is read, on the Dashboard's background with its own
 * picture across the top. With the id `new` (the sidebar's "+") it is the generic page of an item that is made when something is typed.
 */
export default function ProjectPanel({ id }: PanelProps) {
  const resource = resourceByName('projects')!
  useEffect(() => {
    if (id) dropFocus(resource.name, id)
  }, [resource.name, id])
  if (!id) return <p className="p-4 text-body text-fg-muted">Not found.</p>
  if (isNewId(id)) return <NewItemEditor resource={resource} />
  return (
    // As the Dashboard: its background behind it all (dark theme), down over the page's padding at its foot (PanelPage)
    <div className="relative -mb-20 min-h-full pb-20">
      <NightBackdrop skyImage={projectSky} dim={0.35} />
      <ResourceItemGate key={id} resource={resource} id={id}>
        {(item) => <ProjectPage key={item.id} resource={resource} item={item} />}
      </ResourceItemGate>
    </div>
  )
}
