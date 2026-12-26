import type { ReactNode } from 'react'
import { ContentsIcon, EnlargeIcon, MessagesIcon, ShrinkIcon, NoteIcon } from '../../../components/ui/icons/icons'
import IconButton from '../../../components/ui/buttons/IconButton'
import { TREE_ROW_LOOK } from '../../../components/ui/rowStyles'
import WoodCorners from '../../../components/layout/sidebar/WoodCorners'

/** The elements of the left column the tool buttons open */
export type SidePart = 'contents' | 'messages' | 'notes'

type Props = {
  zoomed: boolean
  onZoom: () => void
  /** Which elements are open */
  open: Set<SidePart>
  onToggle: (part: SidePart) => void
  messages: number
  notes: number
}

/** Each button fills its box (below); its icon as big as the closed sidebar's */
const BIG = 'size-full [&>svg]:size-(--sidebar-icon-closed)!'

/** A button's box: the look, border, corners and height of the sidebar's Explore and Trash; lit while its element is open */
function Tool({ children }: { children: ReactNode }) {
  return (
    <span className={`article-tool ${TREE_ROW_LOOK} relative flex size-(--sidebar-row) has-[[aria-pressed=true]]:[--input-bg-now:var(--input-bg-focus)]`}>
      {children}
      <WoodCorners />
    </span>
  )
}

/** A count on a tool button's corner */
function Count({ n }: { n: number }) {
  if (n === 0) return null
  return (
    <span aria-hidden className="pointer-events-none absolute -end-1 -top-1 min-w-4 bg-fg px-1 text-center text-[0.625rem] leading-4 font-medium text-surface">
      {n > 99 ? '99+' : n}
    </span>
  )
}

/**
 * The tool buttons on the article body's left edge, centred on its line, right under the banner (its height, `--banner-h`, set by the body: it follows the banner smoothly) and staying near the view's top while it scrolls: Zoom (first: the
 * article fills the window), Contents, Messages and Notes (their elements open in the left column) one at a time
 */
export default function RoundTools({ zoomed, onZoom, open, onToggle, messages, notes }: Props) {
  return (
    // As tall as the body, on its left line, starting under the title's ribbon (ArticleTitle); the column inside stays near the view's top
    <div className="pointer-events-none absolute inset-y-0 start-0 z-30 -translate-x-1/2">
      <div className="pointer-events-auto sticky top-20 mt-[calc(var(--banner-h,11rem)+6.5rem+28px)] flex flex-col gap-1 transition-[margin] duration-300 ease-out motion-reduce:transition-none">
        <Tool>
          <IconButton className={BIG} icon={zoomed ? ShrinkIcon : EnlargeIcon} label={zoomed ? 'Leave the zoom (Esc)' : 'Zoom: the article fills the window'} aria-pressed={zoomed} onClick={onZoom} />
        </Tool>
        <Tool>
          <IconButton className={BIG} icon={ContentsIcon} label="Contents" aria-pressed={open.has('contents')} onClick={() => onToggle('contents')} />
        </Tool>
        <span className="relative">
          <Tool>
            <IconButton className={BIG} icon={MessagesIcon} label={`Messages (${messages})`} aria-pressed={open.has('messages')} onClick={() => onToggle('messages')} />
          </Tool>
          <Count n={messages} />
        </span>
        <span className="relative">
          <Tool>
            <IconButton className={BIG} icon={NoteIcon} label={`Notes (${notes})`} aria-pressed={open.has('notes')} onClick={() => onToggle('notes')} />
          </Tool>
          <Count n={notes} />
        </span>
      </div>
    </div>
  )
}
