import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AddIcon } from '../icons/icons'
import { useTimeout } from '../../../lib/useTimeout'
import Button from '../buttons/Button'
import ButtonLook from '../buttons/ButtonLook'
import type { ButtonIcon } from '../icons/IconSlot'
import { extendShift, roomOf } from './extendShift'
import { FOCUS_RING, LIST_ITEM, TREE_ROW_LOOK } from '../rowStyles'

// The box that grows (styles/buttons.css, "ExtendMenu"): closed, its button shows; open, it holds the button and, under it, the options. ghost's is a
// secondary button's face. create's (a primary green button, "Add +") and underline's (an Underline button, "Sort by") look, open, as a sidebar object,
// create's with the button's own metal frame round it
const BOX = {
  ghost: 'ui-btn ui-extend',
  create: 'ui-extend ui-extend-row ui-extend-framed',
  underline: 'ui-extend ui-extend-row',
  // an Underline button with a background while hovered ("Add +" of a folder), its box gray
  quiet: 'ui-extend ui-extend-row ui-extend-gray',
} as const

/** The options' list: its distance to the box's edge */
const LIST = {
  ghost: '',
  create: 'px-[14px] pb-[9px]',
  underline: '',
  quiet: '',
} as const

/** create's and underline's open boxes have the same sizes (px): this wide (wider only for a wider option), the button in a head as tall as a primary button
 *  (styles/buttons.css .ui-btn-primary), a lower button in its middle, so the box reaches above it */
const OPEN = { width: 132, head: 46 } as const

export type ExtendMenuItem<T extends string> = { value: T; label: string; icon?: ButtonIcon }

type Content = ReactNode | ((open: boolean) => ReactNode)

type Props<T extends string> = {
  /** ghost: a secondary button that grows into its menu; create: a primary green button with a + ("Add +"); underline: an Underline button; quiet: "Add +" with no frame, a background while hovered, and a gray menu. All grow into their menu */
  variant?: keyof typeof BOX
  items: ExtendMenuItem<T>[]
  /** The option the closed button already shows (e.g. the current kind): left out of the options */
  value?: T | null
  onSelect: (value: T) => void
  /** The menu's name, for screen readers */
  label: string
  /** The button's content (e.g. "Sort by ▾"; create: its label, the + is added); a function gets whether the menu is open */
  children: Content
  /** ghost: which way it extends: down from the button (default), or up (for a button at the bottom of its container) */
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
  const above = variant === 'create' && button ? Math.max(0, (OPEN.head - button.height) / 2) : 0
  const openWidth = Math.max(button?.width ?? 0, options.width, variant === 'ghost' ? 0 : OPEN.width)
  const show = (next: boolean) => {
    if (!next) return close()
    clearClosingTimer()
    setClosing(false)
    setOpen(true)
    const wrap = wrapRef.current
    if (wrap && button) setShift(extendShift(wrap.getBoundingClientRect(), openWidth, roomOf(wrap)))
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

  const look = variant === 'create' ? 'primary' : variant === 'ghost' ? 'secondary' : 'underline'
  const plus = variant === 'create' || variant === 'quiet'
  const quiet = variant === 'quiet' ? 'ui-quiet ui-roomy' : ''

  const row = variant !== 'ghost'
  const ITEM_LOOK = row ? `${LIST_ITEM} ${variant === 'create' ? 'min-h-(--sidebar-row)' : 'ui-extend-option'} text-body whitespace-nowrap ${FOCUS_RING}` : 'ui-extend-item'
  // While it is open, and until it has folded back
  const showing = open || closing

  // Until measured, it is just the button
  const grown: Size | undefined = button
    ? open
      ? { width: openWidth, height: 2 * above + button.height + options.height }
      : button
    : undefined

  // A create button's + turns into an ✕ while its menu is open
  const content = (isOpen: boolean) => (
    <>
      {render(children, isOpen)}
      {plus && <span className="ui-extend-turn flex"><AddIcon /></span>}
    </>
  )
  const toggle = {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': id,
    onClick: () => show(!open),
    className: `w-full shrink-0 ${quiet}`,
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
        className={ITEM_LOOK}
      >
        {Icon && <Icon className={row ? 'size-(--btn-icon-size) shrink-0' : 'opacity-70'} />}
        <span className="flex-1">{item.label}</span>
      </button>
    )
  })

  return (
    // The space in the layout: exactly the button's size (a copy of it, invisible), never the grown size. Flex, not
    // inline: no line box around the copy, so nothing is added below it and the button stays centred in its row
    // In front of everything beside it while it is open (and while it folds back)
    <div ref={wrapRef} className={`relative inline-flex ${variant === 'underline' ? 'ui-extend-wrap-plain' : ''} ${showing ? (row ? 'z-50' : 'z-30') : ''} ${className}`}>
      <div ref={sizerRef} aria-hidden className="invisible flex">
        <ButtonLook variant={look} tone="green" className={`gap-(--btn-gap) ${quiet}`}>{content(false)}</ButtonLook>
      </div>
      {/* The options, laid out in full but unseen: their natural size is what the button grows to */}
      <div ref={optionsRef} aria-hidden className={`${row ? LIST[variant] : BOX[variant]} invisible pointer-events-none absolute top-0 left-0 -z-10 inline-flex w-max flex-col`}>
        {items.map((item) => (
          <span key={item.value} className={ITEM_LOOK}>
            {item.icon && <span className="size-(--btn-icon-size) shrink-0" />}
            {item.label}
          </span>
        ))}
      </div>

      {/* The box: it grows (and wider) over what's beside it, down from the button or up. Its brackets are drawn on this
          box, so they move out to the corners of the dropdown as it grows */}
      <div
        style={grown && { ...grown, marginLeft: shift, ...(above > 0 && { top: open ? -above : 0, paddingTop: open ? above : 0, rowGap: above }) }}
        data-open={open}
        data-closing={closing}
        // Anchored at the button's centre: growing wider, it extends the same on both sides, and the
        // button's own content (centred) stays where it is (next to an edge the whole box moves over a little: `shift`)
        className={`${BOX[variant]} ${row && showing ? `${TREE_ROW_LOOK} overflow-hidden` : ''} absolute ${direction === 'up' ? 'bottom-0 flex-col-reverse' : 'top-0 flex-col'} flex left-1/2 -translate-x-1/2 z-20`}
      >
        <Button variant={look} {...toggle} className={`${toggle.className} gap-(--btn-gap)`}>
          {content(open)}
        </Button>
        <div id={id} role="menu" aria-label={label} inert={!open} className={`ui-extend-menu flex shrink-0 flex-col ${LIST[variant]}`}>
          {menuItems}
        </div>
      </div>
    </div>
  )
}
