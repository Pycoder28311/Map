import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddIcon } from '../icons/icons'
import { useTimeout } from '../../../lib/useTimeout'
import Button from '../buttons/Button'
import ButtonLook from '../buttons/ButtonLook'
import type { ButtonIcon } from '../icons/IconSlot'
import { extendShift, roomOf } from './extendShift'
import { FOCUS_RING, LIST_ITEM, TREE_ROW_LOOK } from '../rowStyles'

// The box that grows is a button of the same look (styles/buttons.css, "ExtendMenu"): closed, its button shows; open,
// it is the button's face, with the options in it
// it is the button's face, with the options in it. ghost is a secondary button, create a primary green one ("Add +"). underline,
// an Underline button ("Sort by"), does not grow: its options pop up in a box under it, the box looking as a sidebar object
const BOX = {
  ghost: 'ui-btn ui-extend',
  create: 'ui-btn ui-extend',
  underline: `ui-sort-popup ${TREE_ROW_LOOK} p-sm`,
} as const

export type ExtendMenuItem<T extends string> = { value: T; label: string; icon?: ButtonIcon }

type Content = ReactNode | ((open: boolean) => ReactNode)

type Props<T extends string> = {
  /** ghost: a secondary button; create: a primary green button with its icon on the right ("Add +"); underline: an Underline button, its menu under it */
  variant?: keyof typeof BOX
  items: ExtendMenuItem<T>[]
  /** The option the closed button already shows (e.g. the current kind): left out of the options */
  value?: T | null
  onSelect: (value: T) => void
  /** The menu's name, for screen readers */
  label: string
  /** The button's content (e.g. "Sort by ▾"; create: its label); a function gets whether the menu is open (e.g. to show an ✕) */
  children: Content
  /** create: its icon. Left out: a + that turns into an ✕ while open */
  splitIcon?: Content
  /** create: the label while open (the button's own label is then not a choice any more) */
  openLabel?: ReactNode
  /** create: which side its icon is on */
  iconPosition?: 'left' | 'right'
  /** Which way it extends: down from the button (default), or up (for a button at the bottom of its container) */
  direction?: 'down' | 'up'
  className?: string
}

const render = (content: Content, open: boolean) => (typeof content === 'function' ? content(open) : content)

type Size = { width: number; height: number }

/** How long it takes to fold back (ms): the box's width / height transition in styles/buttons.css */
const CLOSE_MS = 200

/**
 * A dropdown button that extends: clicked, the button itself grows downward and its options are part
 * of it (the same colour and corners), so the menu is an extension of the button. An option wider
 * than the button makes the button grow wider too, over the same time, to fit it: the same on both
 * sides, so the button's own text stays where it is. It overlays what's
 * below it (the space it takes in the layout stays the button's); a click outside, Esc or a pick folds
 * it back.
 *
 *   <ExtendMenu variant="ghost" label="Sort" value={sort} onSelect={setSort} items={[{ value: 'new', label: 'Newest' }]}>
 *     Sort by
 *   </ExtendMenu>
 */
export default function ExtendMenu<T extends string>({
  variant = 'ghost',
  items: allItems,
  value,
  onSelect,
  label,
  children,
  splitIcon,
  openLabel = 'None',
  iconPosition = 'right',
  direction = 'down',
  className = '',
}: Props<T>) {
  const id = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  // The button's own size (a copy of its content, in the layout) and the options' natural size
  const sizerRef = useRef<HTMLDivElement>(null)
  const optionsRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [button, setButton] = useState<Size | null>(null)
  const [options, setOptions] = useState<Size>({ width: 0, height: 0 })
  // While it folds back (CLOSE_MS): it keeps its open look and only shrinks (styles/buttons.css, data-closing)
  const [closing, setClosing] = useState(false)
  const { set: setClosingTimer, clear: clearClosingTimer } = useTimeout()
  // How far the open box is moved so that it stays in view, next to an edge (extendShift.ts); 0 almost always
  const [shift, setShift] = useState(0)
  const close = useCallback(() => {
    setOpen(false)
    setShift(0)
    setClosing(true)
    setClosingTimer(() => setClosing(false), CLOSE_MS)
  }, [setClosingTimer])
  const show = (next: boolean) => {
    if (!next) return close()
    clearClosingTimer()
    setClosing(false)
    setOpen(true)
    const wrap = wrapRef.current
    if (wrap && button) setShift(extendShift(wrap.getBoundingClientRect(), Math.max(button.width, options.width), roomOf(wrap)))
  }
  // Only what the button doesn't already show
  const items = allItems.filter((item) => item.value !== value)

  // Measured: the button, and the options laid out in full (the list is cut by the growing height,
  // not by its own width, so its natural width is the widest option)
  useLayoutEffect(() => {
    const sizer = sizerRef.current
    const list = optionsRef.current
    if (!sizer || !list) return
    // Rounded up: text is a fraction of a pixel wider than offsetWidth says, and a box a hair too
    // narrow for it would break it onto a second line
    const size = (el: HTMLElement): Size => {
      const rect = el.getBoundingClientRect()
      return { width: Math.ceil(rect.width), height: Math.ceil(rect.height) }
    }
    const measure = () => {
      setButton(size(sizer))
      setOptions(size(list))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(sizer)
    observer.observe(list)
    return () => observer.disconnect()
  }, [items.length])

  // Open: Esc or a press outside folds it back
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  const look = variant === 'create' ? 'primary' : variant === 'underline' ? 'underline' : 'secondary'

  // Until measured, it is just the button
  const grown: Size | undefined = button
    ? open
      ? { width: Math.max(button.width, options.width), height: button.height + options.height }
      : button
    : undefined

  // A create button's content, closed (the sizer's copy) or as it is now: its label ("None" while open, both in one cell so it never
  // changes size: styles/buttons.css .ui-extend-labels) and its icon, a + that turns into an ✕ while open
  const createIcon = splitIcon === undefined ? <span className="ui-extend-turn flex"><AddIcon /></span> : render(splitIcon, open)
  const createContent = (isOpen: boolean) => (
    <>
      {iconPosition === 'left' && createIcon}
      <span className="ui-extend-labels">
        <span data-shown={!isOpen}>{render(children, isOpen)}</span>
        <span data-shown={isOpen}>{openLabel}</span>
      </span>
      {iconPosition === 'right' && createIcon}
    </>
  )
  const content = (isOpen: boolean) => (variant === 'create' ? createContent(isOpen) : render(children, isOpen))
  const toggle = {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': id,
    onClick: () => show(!open),
    className: 'w-full shrink-0',
    style: button ? { height: button.height } : undefined,
  }

  const menuItems = items.map((item) => {
    const Icon = item.icon
    return (
      <button
        key={item.value}
        type="button"
        role="menuitem"
        onClick={() => {
          close()
          onSelect(item.value)
        }}
        className={variant === 'underline' ? `${LIST_ITEM} min-h-(--sidebar-row) text-body whitespace-nowrap ${FOCUS_RING}` : 'ui-extend-item'}
      >
        {Icon && <Icon className={variant === 'underline' ? 'size-(--btn-icon-size) shrink-0' : 'opacity-70'} />}
        <span className="flex-1">{item.label}</span>
      </button>
    )
  })

  // underline: the button stays as it is, the menu is a box of its own under it
  if (variant === 'underline') {
    return (
      <div ref={wrapRef} className={`relative inline-flex ui-extend-wrap-plain ${open ? 'z-50' : ''} ${className}`}>
        <Button variant="underline" {...toggle} className="gap-(--btn-gap)" style={undefined}>
          {content(open)}
        </Button>
        {open && (
          <div id={id} role="menu" aria-label={label} className={`${BOX.underline} absolute top-full left-1/2 mt-(--menu-offset) flex min-w-(--menu-min-w) -translate-x-1/2 flex-col`}>
            {menuItems}
          </div>
        )}
      </div>
    )
  }

  return (
    // The space in the layout: exactly the button's size (a copy of it, invisible), never the grown size. Flex, not
    // inline: no line box around the copy, so nothing is added below it and the button stays centred in its row
    // In front of everything beside it while it is open (and while it folds back)
    <div ref={wrapRef} className={`relative inline-flex ${open || closing ? 'z-30' : ''} ${className}`}>
      <div ref={sizerRef} aria-hidden className="invisible flex">
        <ButtonLook variant={look} tone="green" className="gap-(--btn-gap)">{content(false)}</ButtonLook>
      </div>
      {/* The options, laid out in full but unseen: their natural size is what the button grows to */}
      <div ref={optionsRef} aria-hidden className={`${BOX[variant]} invisible pointer-events-none absolute top-0 left-0 -z-10 inline-flex flex-col`}>
        {items.map((item) => (
          <span key={item.value} className="ui-extend-item">
            {item.icon && <span className="size-(--btn-icon-size) shrink-0" />}
            {item.label}
          </span>
        ))}
      </div>

      {/* The box: it grows (and wider) over what's beside it, down from the button or up. Its brackets are drawn on this
          box, so they move out to the corners of the dropdown as it grows */}
      <div
        style={grown && { ...grown, marginLeft: shift }}
        data-open={open}
        data-closing={closing}
        // Anchored at the button's centre: growing wider, it extends the same on both sides, and the
        // button's own content (centred) stays where it is (next to an edge the whole box moves over a little: `shift`)
        className={`${BOX[variant]} absolute ${direction === 'up' ? 'bottom-0 flex-col-reverse' : 'top-0 flex-col'} flex left-1/2 -translate-x-1/2 z-20`}
      >
        <Button variant={look} {...toggle} className={`${toggle.className} gap-(--btn-gap)`}>
          {content(open)}
        </Button>
        <div id={id} role="menu" aria-label={label} inert={!open} className="ui-extend-menu flex shrink-0 flex-col">
          {menuItems}
        </div>
      </div>
    </div>
  )
}
