import { Link } from 'react-router-dom'
import IconButton from './buttons/IconButton'
import { ForwardIcon } from './icons/icons'
import type { PlainIcon } from './icons/IconSlot'

// Full class strings so Tailwind can detect them at build time.
// Every title looks the same: underlined while hovered
const TITLE =
  'ms-0.5 shrink-0 rounded-(--corner-sm) text-[16px] leading-5 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-accent'
const FADE = 'transition-opacity duration-(--sidebar-duration) ease-out motion-reduce:transition-none'
// Compact: as wide as a compact tree row (its icon's box + the row padding), so it lines up with the icons
const RAIL_LINE_W = 'w-[calc(2*var(--btn-px)+var(--btn-icon-size)+2*var(--btn-close-p))]'

type Props = {
  /** Text before the line, e.g. "Projects"; none: just the line */
  label?: string
  /** The label is a link to this page (e.g. the Notes page) */
  labelTo?: string
  /** An arrow at the right end that opens a popover, by its id (the sidebar's projects dropdown); the label opens it too */
  toggle?: { open: boolean; label: string; popover: string; /** Its icon in the closed sidebar, in place of the arrow */ railIcon?: PlainIcon }
  /** A small button at the right end, e.g. "New note" */
  action?: { icon: PlainIcon; /** Its icon in the closed sidebar */ railIcon?: PlainIcon; label: string; onClick: () => void; disabled?: boolean }
  /** Icons-only sidebar: its arrow or button stands where the short line would (Projects, Notes) */
  rail?: boolean
  /** Icons-only sidebar: only a short line shows; the height stays, so nothing below moves */
  compact?: boolean
  className?: string
}

/**
 * The line between two parts of a list (e.g. the sidebar's sections): [label] ──── [button], both
 * optional. Always --divider-h tall, with or without a label, open or compact.
 *
 *   <Divider label="Notes" action={{ icon: LuPlus, label: 'New note', onClick }} />
 */
export default function Divider({ label, labelTo, toggle, action, rail = false, compact = false, className = '' }: Props) {
  const inRail = compact && rail
  const hidden = compact && !rail ? 'pointer-events-none opacity-0' : ''
  const tabIndex = hidden ? -1 : undefined
  // The arrow and the action: one size of button and icon (in the rail, the icon as big as the rows'), at the row's right end, level with the rows' right edge
  // (the arrow's line is the +'s)
  const iconSize = `icon-thin ${inRail ? 'size-(--sidebar-icon-closed)!' : 'size-6!'}`
  const place = `${FADE} ${hidden}`
  const arrow = toggle && (
    <IconButton
      icon={(inRail && toggle.railIcon) || ForwardIcon}
      label={toggle.label}
      aria-expanded={toggle.open}
      aria-haspopup="menu"
      popoverTarget={toggle.popover}
      tabIndex={tabIndex}
      iconClassName={iconSize}
      className={place}
    />
  )
  const button = action && (
    <IconButton
      icon={(inRail && action.railIcon) || action.icon}
      label={action.label}
      onClick={action.onClick}
      disabled={action.disabled}
      tabIndex={tabIndex}
      iconClassName={iconSize}
      className={place}
    />
  )
  if (inRail) {
    return (
      <div role="separator" aria-label={label} className={`flex h-(--divider-h) shrink-0 items-center ${className}`}>
        <span className={`flex justify-center ${RAIL_LINE_W}`}>{arrow || button}</span>
      </div>
    )
  }
  return (
    <div role="separator" aria-label={label} className={`relative flex h-(--divider-h) shrink-0 items-center gap-sm ${className}`}>
      {label &&
        (labelTo ? (
          <Link to={labelTo} tabIndex={tabIndex} className={`${TITLE} ${FADE} ${hidden}`}>
            {label}
          </Link>
        ) : toggle ? (
          // The title opens the dropdown too, as its arrow does
          <button type="button" popoverTarget={toggle.popover} aria-haspopup="menu" aria-expanded={toggle.open} tabIndex={tabIndex} className={`${TITLE} cursor-pointer ${FADE} ${hidden}`}>
            {label}
          </button>
        ) : (
          <span className={`${TITLE} ${FADE} ${hidden}`}>{label}</span>
        ))}
      <span aria-hidden className={`h-0.5 flex-1 bg-(--divider-line) ${FADE} ${hidden}`} />
      {arrow}
      {/* At the row's right edge, in line with the rows' own right icons */}
      {button}
      {/* Compact: the short line in the rail */}
      <span
        aria-hidden
        className={`pointer-events-none absolute start-0 top-1/2 h-0.5 -translate-y-1/2 ${RAIL_LINE_W} bg-(--divider-line) ${FADE} ${compact ? '' : 'opacity-0'}`}
      />
    </div>
  )
}
