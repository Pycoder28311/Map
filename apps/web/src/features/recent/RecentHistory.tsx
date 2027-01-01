import { useState } from 'react'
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
          className="ui-quiet ui-roomy ui-bold-icon"
        >
          <span>Recent History</span>
          <ExpandIcon className="ui-extend-flip size-4" aria-hidden />
        </Button>
      }
    >
      <div className="recent-menu w-80">
        <RecentList place="nav-recent" limit={10} allHref="/dashboard" afterOpen={() => setOpen(false)} />
      </div>
    </BarPopout>
  )
}
