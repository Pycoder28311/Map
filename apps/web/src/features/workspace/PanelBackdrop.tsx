import { isNewId } from '../../lib/resource/newItem'
import NightBackdrop from '../dashboard/NightBackdrop'
import { isStarterId } from '../starters/starterItems'
import type { PanelRef } from './types'

/** The notes (their list and a note's own page) keep the plain page */
const PLAIN = ['note', 'notes']
/** These draw the rocks themselves, scrolling with what is on them: the Dashboard (a project's page too) and a saved article's page */
const ownRocks = ({ type, id }: PanelRef) => type === 'dashboard' || ((type === 'project' || type === 'article') && !isNewId(id) && !isStarterId(id))

/**
 * The Dashboard's rocks behind a panel (dark theme), the background of every page but the notes' and the profile. Its parent is
 * `relative isolate`, and it lies behind everything else in it
 */
export default function PanelBackdrop({ panel }: { panel: PanelRef }) {
  if (PLAIN.includes(panel.type) || ownRocks(panel)) return null
  return (
    <div className="absolute inset-0 -z-10">
      {/* (an article's is as light as its own page's) */}
      <NightBackdrop sky={false} dim={panel.type === 'article' ? 0 : 0.35} />
    </div>
  )
}
