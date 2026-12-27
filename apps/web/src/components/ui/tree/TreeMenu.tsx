import { Fragment, useCallback, useId, useRef, type CSSProperties, type ReactNode, type ToggleEvent } from 'react'
import { ForwardIcon, MoreIcon } from '../icons/icons'
import type { PlainIcon } from '../icons/IconSlot'
import {
  DOT,
  DOT_SLOT,
  BLOOM,
  ITEM_CONTENT,
  BACKDROP,
  SEPARATOR_IN,
  TRIGGER_BAR,
  TRIGGER_BARS,
  TRIGGER_DOT,
  TRIGGER_DOTS_X,
  TRIGGER_WHILE_OPEN,
  itemVars,
  menuVars,
  setTriggerOrigin,
} from './menuAnimation'
import { ICON_EFFECT_GROUP, iconEffectClass, type IconEffects } from '../icons/iconEffects'
import { ICON_BG, ICON_BOX, ICON_BUTTON, ICON_SHOW } from './treeIconStyles'
import type { TreeIconBg, TreeIconShow, TreeMenuGroup, TreeMenuItem } from './types'

// Full class strings so Tailwind can detect them at build time.
// A native popover (top layer: above everything, never cut by the sidebar's scroll area; closes on
// a click outside or Esc). UA defaults reset (inset, margin, overflow: the dots fly in from above
// it); left/top are set when it opens. Opening: the dots animation (menuAnimation.ts); closing: at once.
// Its look is drawn by BACKDROP (it grows with the items); its border stays, see-through, for the sizes
const MENU =
  'inset-auto m-0 overflow-visible min-w-(--menu-min-w) rounded-(--menu-radius) border-(length:--menu-border) border-transparent ' +
  'bg-transparent p-(--menu-p) text-fg'

/**
 * A menu as a panel over the trigger (a Dashboard card's ⋯): its first row is Cancel, its ✕ where the trigger's dots were, then a row for each item, an icon and
 * its name, sharing the panel's height (styles/buttons.css .ui-panel-menu). Lengths in px
 */
export type Panel = {
  /** From the trigger's top left corner to the panel's */
  x: number
  y: number
  width: number
  height: number
  /** The icons' column, and Cancel's row */
  column: number
  head: number
  /** The ✕, placed in the panel */
  cross: ReactNode
  /** How long it takes to fold back on Cancel (ms): it is marked data-closing meanwhile, then hidden. Not set: hidden at once. (A CSS
   *  transition on `display` alone does not play on close in every browser) */
  closeMs?: number
  /** Its look, what is drawn behind its rows, and its colours */
  className: string
  backdrop?: ReactNode
  colours: { face: string; light: string; deep: string; outline: string; ink: string }
}

// Fixed height: the dots animation computes where each item is from it
export const ITEM =
  'relative flex h-(--menu-item-h) w-full items-center rounded-(--menu-item-radius) px-(--menu-item-px) text-body text-start ' +
  'cursor-pointer transition-colors duration-150 ease-out hover-fill ' +
  'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent'

// Items and the lines between groups, --menu-gap apart
const LIST = 'flex flex-col gap-(--menu-gap)'

// The line between groups: 1px + --menu-sep-space above and below (the dots animation counts it),
// inset like the items' text
const SEPARATOR = 'mx-(--menu-item-px) my-(--menu-sep-space) h-px shrink-0 bg-line'

// A submenu, beside the item that opens it: a native popover too, inside the menu's (so the menu stays open under it), drawn as a
// plain card (no dots animation)
export const SUBMENU =
  'inset-auto m-0 min-w-(--menu-min-w) rounded-(--menu-radius) border-(length:--menu-border) border-line bg-surface p-(--menu-p) text-fg shadow-lg'

// A trigger that fills its square piece (inside the piece's own padding), square corners (the bar's)
const FILL = 'inline-flex size-full shrink-0 items-center justify-center rounded-(--btn-close-radius) transition-[opacity,background-color] duration-200 ease-out'

const panelVars = ({ width, height, column, head, colours }: Panel, rows: number) =>
  ({
    width,
    height,
    '--column': `${column}px`,
    '--head': `${head}px`,
    '--rows': rows,
    '--face': colours.face,
    '--light': colours.light,
    '--deep': colours.deep,
    '--edge': colours.outline,
    '--ink': colours.ink,
  }) as CSSProperties

/** The menu never starts closer than this to the window's left edge (px) */
const EDGE = 8

type Props = {
  /** The trigger's name, e.g. "More: City Parks" */
  label: string
  show?: TreeIconShow
  bg?: TreeIconBg
  /** The trigger's hover/click effects (both on by default) */
  effects?: IconEffects
  /** Groups of actions, a line between them */
  groups: TreeMenuGroup[]
  /** A floating bar to hang under instead of the trigger: its left edge, its width as the most, below it (not left of it) */
  anchor?: () => Element | null
  /** The trigger fills its parent (a square piece): no padding or corners of its own, a bigger icon, the whole square clickable */
  fill?: boolean
  /** Hangs under this element (the trigger's square piece) instead of the trigger: its left edge, --spacing-sm below it, as wide as it needs */
  under?: () => Element | null
  /** No dots animation: the menu is a plain card that shows and hides at once, and the trigger's ⋯ stays a ⋯ */
  plain?: boolean
  /** The menu as a panel over the trigger, instead of the app's card under it */
  panel?: Panel
  /** The trigger's icon in place of the animated dots */
  icon?: PlainIcon
}

/**
 * A right icon of a tree row that opens a menu of actions, with the dots animation (menuAnimation.ts):
 * the ⋯ becomes a queue of dots, one per item; the
 * front one slides down and pops into its button while the rest move up to take its place. The menu's top-left corner sits just below
 * the trigger, moved left by the menu's corner radius (--menu-radius). Closes on a pick, a click outside, Esc, scrolling
 * or resizing (it would no longer sit under its trigger).
 */
export default function TreeMenu({ label, show = 'always', bg, effects, groups, anchor, fill = false, under, plain = false, panel, icon: OwnIcon }: Props) {
  const id = useId()
  const count = groups.reduce((n, group) => n + group.length, 0)
  if (panel) plain = true
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = () => menuRef.current?.hidePopover()

  // Cancel on a panel that folds back: it stays open while it does
  const cancel = () => {
    const menu = menuRef.current
    if (!menu || !panel?.closeMs || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return close()
    menu.dataset.closing = ''
    window.setTimeout(() => {
      if (menu.isConnected && menu.matches(':popover-open')) menu.hidePopover()
      delete menu.dataset.closing
    }, panel.closeMs)
  }

  // Placed before it shows, so it never appears in the wrong spot. Moved left by its own corner
  // radius, so the straight part of its edge (not the curve) lines up with the trigger
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    const trigger = triggerRef.current
    if (e.newState !== 'open' || !trigger) return
    const menu = e.currentTarget
    menu.style.transition = ''
    const rect = (anchor?.() ?? under?.() ?? trigger).getBoundingClientRect()
    if (panel) {
      // Over the trigger, moved left where the window ends
      menu.style.left = `${Math.max(EDGE, Math.min(rect.left + panel.x, window.innerWidth - EDGE - panel.width))}px`
      menu.style.top = `${rect.top + panel.y}px`
      return
    }
    const style = getComputedStyle(menu)
    // Under a bar: its own left edge, not moved left of it
    const left = anchor || under ? rect.left : Math.max(EDGE, rect.left - (parseFloat(style.borderTopLeftRadius) || 0))
    if (anchor) menu.style.maxWidth = `${rect.width}px`
    const top = rect.bottom + (under ? 4 : parseFloat(style.getPropertyValue('--menu-offset')) || 0)
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    setTriggerOrigin(menu, trigger.getBoundingClientRect(), left, top)
  }

  // The page moved from under it: gone at once, not folding back in the wrong place
  const closeNow = useCallback(() => {
    const menu = menuRef.current
    if (!menu) return
    menu.style.transition = 'none'
    menu.hidePopover()
  }, [])

  // While open: close on scroll / resize (listening only then)
  const watch = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.newState === 'open') {
      window.addEventListener('scroll', closeNow, { capture: true, once: true })
      window.addEventListener('resize', closeNow, { once: true })
    } else {
      window.removeEventListener('scroll', closeNow, { capture: true })
      window.removeEventListener('resize', closeNow)
    }
  }

  return (
    // group/menu: the trigger's ⋯ and − follow whether this menu is open
    <span style={menuVars(count)} className="group/menu contents">
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={id}
        aria-label={label}
        title={label}
        className={`${ICON_EFFECT_GROUP} ${fill ? FILL : ICON_BOX} ${ICON_SHOW[show]} ${ICON_BG[bg ?? 'hover']} ${plain ? '' : TRIGGER_WHILE_OPEN} ${ICON_BUTTON}`}
      >
        {OwnIcon ? <OwnIcon className="size-(--btn-icon-size)" /> : plain ? <MoreIcon aria-hidden className={fill ? 'size-5' : 'size-(--btn-icon-size)'} /> : <TriggerIcon className={iconEffectClass(effects)} big={fill} />}
      </button>

      <div ref={menuRef} id={id} popover="auto" role="menu" aria-label={label} onBeforeToggle={place} onToggle={watch} style={panel && panelVars(panel, count)} className={panel ? `ui-panel-menu inset-auto m-0 overflow-visible ${panel.className}` : plain ? `${SUBMENU} origin-top-left animate-dropdown-in motion-reduce:animate-none` : MENU}>
        {!plain && <span aria-hidden className={BACKDROP} />}
        {panel && (
          <>
            {panel.backdrop}
            <button type="button" role="menuitem" onClick={cancel} className="ui-panel-item ui-panel-head">
              {panel.cross}
              Cancel
            </button>
          </>
        )}
        <div className={LIST}>
          {groups.map((group, g) => {
            // Index of the group's first item among all items
            const start = groups.slice(0, g).reduce((n, prev) => n + prev.length, 0)
            return (
              <Fragment key={g}>
                {g > 0 && <div role="separator" style={itemVars(start, g)} className={`${SEPARATOR} ${plain ? '' : SEPARATOR_IN}`} />}
                {group.map((item, j) => (
                  <MenuItem key={item.label} item={item} vars={itemVars(start + j, g)} close={close} plain={plain} row={panel !== undefined} />
                ))}
              </Fragment>
            )
          })}
        </div>
      </div>
    </span>
  )
}

/** One item of the menu; with a `submenu`, it opens that beside it (the ▸) instead of acting */
function MenuItem({ item, vars, close, plain = false, row = false }: { item: TreeMenuItem; vars: React.CSSProperties; close: () => void; plain?: boolean; row?: boolean }) {
  const subId = useId()
  // A panel's row: its icon in the icons' column, its name
  if (row && !item.submenu) {
    return (
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          close()
          item.onClick()
        }}
        className="ui-panel-item"
      >
        {item.icon && <item.icon aria-hidden />}
        {item.label}
      </button>
    )
  }
  const content = (
    <>
      {!plain && <span aria-hidden className={BLOOM} />}
      {!plain && (
        <span aria-hidden className={DOT_SLOT}>
          <span className={DOT} />
        </span>
      )}
      <span className={`${plain ? 'relative flex items-center gap-(--menu-icon-gap)' : ITEM_CONTENT} ${item.submenu ? 'w-full' : ''}`}>
        {item.icon && <item.icon className="size-(--btn-icon-size) shrink-0" />}
        {item.label}
        {/* The arrow of a submenu: at the item's right edge, with a background of its own on hover */}
        {item.submenu && <ForwardIcon aria-hidden className={`ms-auto size-(--btn-icon-size) shrink-0 -me-1 box-content p-(--btn-close-p) rounded-(--btn-close-radius) transition-colors hover-faint`} />}
      </span>
    </>
  )
  if (!item.submenu) {
    return (
      <button
        type="button"
        role="menuitem"
        style={vars}
        onClick={() => {
          close()
          item.onClick()
        }}
        className={`${ITEM} ${item.danger ? 'text-danger' : ''}`}
      >
        {content}
      </button>
    )
  }
  // Placed beside its item (to its right, level with its top), before it shows
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== 'open') return
    const trigger = document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(subId)}"]`)
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    // Level with the menu's own top edge (where the menu starts), to the right of the item
    const menuTop = trigger.closest('[role="menu"]')?.getBoundingClientRect().top ?? rect.top
    e.currentTarget.style.left = `${rect.right + 4}px`
    e.currentTarget.style.top = `${menuTop}px`
  }
  return (
    <>
      <button type="button" role="menuitem" aria-haspopup="menu" popoverTarget={subId} style={vars} className={row ? 'ui-panel-item' : ITEM}>
        {row ? (
          <>
            {item.icon && <item.icon aria-hidden />}
            {item.label}
            <ForwardIcon aria-hidden className="ms-auto me-2" />
          </>
        ) : (
          content
        )}
      </button>
      <div id={subId} popover="auto" role="menu" aria-label={item.label} onBeforeToggle={place} className={SUBMENU}>
        {item.submenu.map((sub) => (
          <button
            key={sub.label}
            type="button"
            role="menuitem"
            onClick={() => {
              ;(document.getElementById(subId) as HTMLElement | null)?.hidePopover()
              close()
              sub.onClick()
            }}
            className={`${ITEM} ${sub.danger ? 'text-danger' : ''}`}
          >
            {sub.icon && <sub.icon className="me-(--menu-icon-gap) size-(--btn-icon-size) shrink-0" />}
            {sub.label}
          </button>
        ))}
      </div>
    </>
  )
}

/**
 * The trigger: a ⋯ that hands its dots to the menu's queue when it opens, its places then joining
 * into a −; on close the − splits back into the three dots. Drawn like Lucide's icons (24×24, stroke 2).
 */
function TriggerIcon({ className, big = false }: { className: string; big?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={`${big ? 'size-5' : 'size-(--btn-icon-size)'} ${className}`}>
      {TRIGGER_BARS.map((bar) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={11}
          width={bar.width}
          height={2}
          rx={1}
          fill="currentColor"
          stroke="none"
          className={`${TRIGGER_BAR} ${bar.origin}`}
        />
      ))}
      {TRIGGER_DOTS_X.map((cx) => (
        <circle key={cx} cx={cx} cy={12} r={1} className={TRIGGER_DOT} />
      ))}
    </svg>
  )
}
