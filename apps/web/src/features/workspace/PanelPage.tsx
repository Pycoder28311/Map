import DropZones from './DropZones'
import { panelKey } from './layout'
import PanelBackdrop from './PanelBackdrop'
import PanelContent from './PanelContent'
import { usePanelRegistry } from './registryContext'
import type { PanelRef } from './types'

/**
 * One panel alone (e.g. a project opened from the sidebar): shown like a normal page, filling the
 * content area with no frame, header or rounded corners. Still a drop target, so dragging another
 * item onto it combines the two into panes.
 */
export default function PanelPage({ panel }: { panel: PanelRef }) {
  const registry = usePanelRegistry()

  return (
    // An item's page can be picked to share (features/share): its panel key, e.g. note:5
    <div data-share-id={panel.id ? panelKey(panel) : undefined} className={registry[panel.type].fill ? 'relative isolate h-full' : 'relative isolate min-h-full pb-20'}>
      <PanelBackdrop panel={panel} />
      <PanelContent component={registry[panel.type].component} id={panel.id} />
      <DropZones slot="a" onPage />
    </div>
  )
}
