import { useState, type CSSProperties } from 'react'
import { ExpandIcon, HistoryIcon } from '../../components/ui/icons/icons'
import BarPopout from '../../components/ui/overlays/BarPopout'
import Button from '../../components/ui/buttons/Button'
import RecentList from './RecentList'

/**
 * The navbar's centre: a "Recent History" button; a click opens what was opened lately (the last 10,
 * "Show all" on the Dashboard) in a popout growing out of the bar. Opening a row closes it.
 */
export default function RecentHistory() {
  const [open, setOpen] = useState(false)
  return (
    <BarPopout
      mode="click"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          variant="underline"
          icon={HistoryIcon}
          aria-expanded={open}
          aria-haspopup="dialog"
          // No line: hovered, only the search field's background (--input-bg, styles/fields.css)
          style={{ '--fill': 'var(--input-bg)' } as CSSProperties}
          className="ui-quiet ui-roomy"
        >
          <span>Recent History</span>
          <ExpandIcon className={`size-6 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden />
        </Button>
      }
    >
      <div className="w-80">
        <RecentList place="nav-recent" limit={10} allHref="/dashboard" afterOpen={() => setOpen(false)} />
      </div>
    </BarPopout>
  )
}
