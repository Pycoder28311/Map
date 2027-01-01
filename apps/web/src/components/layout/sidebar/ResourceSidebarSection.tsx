import { useId, useState } from 'react'
import { AddIcon, NoteAddIcon } from '../../ui/icons/icons'
import { ROOTS } from '../../../features/dashboard/childResources'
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

/** A resource's own sidebar section (surfaces.sidebar, group 'own'): its header with "+" (and a link to its page; the projects': their dropdown), then its rows. In the closed sidebar its arrow or "+" stands for the header */
export default function ResourceSidebarSection({ resource, tree, compact, onCreate }: Props) {
  // The projects' label opens a dropdown of them
  const picks = ROOTS.includes(resource)
  const [picking, setPicking] = useState(false)
  const picker = useId()
  return (
    <section aria-label={resource.ui.plural}>
      <Divider
        label={resource.ui.plural}
        labelTo={picks ? undefined : resource.surfaces.page}
        toggle={picks ? { open: picking, label: `Choose a ${resource.ui.label.toLowerCase()}`, popover: picker, railIcon: resource.ui.icon } : undefined}
        // the projects' New is in their dropdown
        action={picks ? undefined : { icon: AddIcon, railIcon: resource.name === 'notes' ? NoteAddIcon : undefined, label: `New ${resource.ui.label.toLowerCase()}`, onClick: onCreate }}
        rail
        compact={compact}
        className="my-3"
      />
      {picks && <ProjectPicker id={picker} resource={resource} onOpenChange={setPicking} onCreate={onCreate} />}
      <ResourceRows resource={resource} tree={tree} compact={compact} />
    </section>
  )
}
