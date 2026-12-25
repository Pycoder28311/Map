import { Fragment, useId, useRef, type ToggleEvent } from 'react'
import { PIXEL } from '../../../styles/pixelUnit'
import { ForwardIcon, MoreIcon } from '../icons/icons'
import {
  DOT,
  DOT_SLOT,
  BLOOM,
  ITEM_CONTENT,
  BACKDROP,
  LEATHER_BACKDROP,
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

// The same, in leather (skin="leather"): its words cream, its padding clear of the leather's edge (styles/buttons.css .ui-leather-menu)
const LEATHER_MENU =
  'ui-leather-menu inset-auto m-0 overflow-visible min-w-(--menu-min-w) border-(length:--menu-border) border-transparent bg-transparent p-(--menu-p)'

// Brass (skin="brass": a book card's ⋯): no animation, it hangs from the trigger as wide as it, one piece with it, its items icons
// only, each named by a tag at its right while pointed at (styles/buttons.css .ui-brass-menu)
const BRASS_MENU = 'ui-brass-menu inset-auto m-0 overflow-visible w-(--tab)'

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
  /** The menu's look: the app's card (default), leather (a card's ⋯: gold edge and pixel corners), or brass (a book card's clasp) */
  skin?: 'card' | 'leather' | 'brass'
}

/**
 * A right icon of a tree row that opens a menu of actions, with the dots animation (menuAnimation.ts):
 * the ⋯ becomes a queue of dots, one per item; the
 * front one slides down and pops into its button while the rest move up to take its place. The menu's top-left corner sits just below
 * the trigger, moved left by the menu's corner radius (--menu-radius). Closes on a pick, a click outside, Esc, scrolling
 * or resizing (it would no longer sit under its trigger).
 */
export default function TreeMenu({ label, show = 'always', bg, effects, groups, anchor, fill = false, under, plain = false, skin = 'card' }: Props) {
  const id = useId()
  const count = groups.reduce((n, group) => n + group.length, 0)
  const brass = skin === 'brass'
  if (brass) plain = true
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const close = () => menuRef.current?.hidePopover()

  // Placed before it shows, so it never appears in the wrong spot. Moved left by its own corner
  // radius, so the straight part of its edge (not the curve) lines up with the trigger
  const place = (e: ToggleEvent<HTMLDivElement>) => {
    const trigger = triggerRef.current
    if (e.newState !== 'open' || !trigger) return
    const menu = e.currentTarget
    const rect = (anchor?.() ?? under?.() ?? trigger).getBoundingClientRect()
    const style = getComputedStyle(menu)
    // Under a bar: its own left edge, not moved left of it
    const left = anchor || under ? rect.left : Math.max(EDGE, rect.left - (parseFloat(style.borderTopLeftRadius) || 0))
    if (anchor) menu.style.maxWidth = `${rect.width}px`
    // Brass hangs from the trigger itself: their left edges in line, over the trigger's two bottom rows (its shade and outline); its side edges
    // are drawn on up over the trigger (.ui-brass-menu::before), so each is one line
    const top = brass ? rect.bottom - 2 * PIXEL : rect.bottom + (under ? 4 : parseFloat(style.getPropertyValue('--menu-offset')) || 0)
    if (brass) menu.style.setProperty('--tab', `${rect.width}px`)
    menu.style.left = `${brass ? rect.left : left}px`
    menu.style.top = `${top}px`
    setTriggerOrigin(menu, trigger.getBoundingClientRect(), left, top)
  }

  // While open: close on scroll / resize (listening only then)
  const watch = (e: ToggleEvent<HTMLDivElement>) => {
    if (e.newState === 'open') {
      window.addEventListener('scroll', close, { capture: true, once: true })
      window.addEventListener('resize', close, { once: true })
    } else {
      window.removeEventListener('scroll', close, { capture: true })
      window.removeEventListener('resize', close)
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
        {plain ? <MoreIcon aria-hidden className={fill ? 'size-5' : 'size-(--btn-icon-size)'} /> : <TriggerIcon className={iconEffectClass(effects)} big={fill} />}
      </button>

      <div ref={menuRef} id={id} popover="auto" role="menu" aria-label={label} onBeforeToggle={place} onToggle={watch} className={brass ? BRASS_MENU : plain ? `${SUBMENU} origin-top-left animate-dropdown-in motion-reduce:animate-none` : skin === 'leather' ? LEATHER_MENU : MENU}>
        {!plain && <span aria-hidden className={skin === 'leather' ? LEATHER_BACKDROP : BACKDROP} />}
        <div className={LIST}>
          {groups.map((group, g) => {
            // Index of the group's first item among all items
            const start = groups.slice(0, g).reduce((n, prev) => n + prev.length, 0)
            return (
              <Fragment key={g}>
                {g > 0 && <div role="separator" style={itemVars(start, g)} className={`${SEPARATOR} ${plain ? '' : SEPARATOR_IN}`} />}
                {group.map((item, j) => (
                  <MenuItem key={item.label} item={item} vars={itemVars(start + j, g)} close={close} plain={plain} tag={brass} />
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
function MenuItem({ item, vars, close, plain = false, tag = false }: { item: TreeMenuItem; vars: React.CSSProperties; close: () => void; plain?: boolean; tag?: boolean }) {
  const subId = useId()
  // An icon alone, its name on a tag beside it
  if (tag && !item.submenu) {
    return (
      <button
        type="button"
        role="menuitem"
        aria-label={item.label}
        onClick={() => {
          close()
          item.onClick()
        }}
        className="ui-brass-item"
      >
        {item.icon && <item.icon aria-hidden />}
        <span aria-hidden className="ui-brass-tag">{item.label}</span>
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
      <button type="button" role="menuitem" aria-haspopup="menu" popoverTarget={subId} style={vars} className={ITEM}>
        {content}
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
