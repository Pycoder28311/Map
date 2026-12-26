import { useState } from 'react'
import { AddIcon } from '../../ui/icons/icons'
import { ROOTS } from '../../../features/dashboard/childResources'
import { useResourceList } from '../../../lib/resource/hooks'
import type { AnyResource } from '../../../resources/types'
import Divider from '../../ui/Divider'
import ProjectPicker from './ProjectPicker'
import ResourceRows, { type SidebarTreeSettings } from './ResourceRows'

type Props = {
  resource: AnyResource
  tree: SidebarTreeSettings
  compact: boolean
  onCreate: () => void
}

/** A resource's own sidebar section (surfaces.sidebar, group 'own'): its header with "+" (and a link to its page), then its rows. Left out of the closed sidebar while it is empty */
export default function ResourceSidebarSection({ resource, tree, compact, onCreate }: Props) {
  // The closed sidebar leaves out an empty section (Notes with no notes), line and all. Not the projects': it also holds the orphans
  const list = useResourceList(resource)
  // The projects' label opens a dropdown of them
  const picks = ROOTS.includes(resource)
  const [picking, setPicking] = useState(false)
  if (compact && !ROOTS.includes(resource) && list.status === 'ready' && list.items.length === 0) return null
  return (
    <section aria-label={resource.ui.plural}>
      <Divider
        label={resource.ui.plural}
        labelTo={picks ? undefined : resource.surfaces.page}
        toggle={picks ? { open: picking, label: `Choose a ${resource.ui.label.toLowerCase()}`, onToggle: () => setPicking(!picking) } : undefined}
        action={{ icon: AddIcon, label: `New ${resource.ui.label.toLowerCase()}`, onClick: onCreate }}
        compact={compact}
        className="my-(--divider-gap)"
      />
      {picks && picking && !compact && <ProjectPicker resource={resource} onPick={() => setPicking(false)} />}
      <ResourceRows resource={resource} tree={tree} compact={compact} />
    </section>
  )
}
