import { useCallback, useEffect, useRef, useState } from 'react'
import { usePageInset } from '../../lib/pageInset'
import { useTimeout } from '../../lib/useTimeout'
import { useOpenLayout } from '../objects/ListRows'
import { single } from '../workspace/layout'
import CreateModal from './CreateModal'
import FabArt, { FAB_PIXELS } from './fabArt'
import { PIXEL } from '../../styles/pixelUnit'
import { onOpenCreate } from './openCreate'
import Button from '../../components/ui/buttons/Button'
import PanelFrame from '../../components/ui/buttons/PanelFrame'

/** The frame's growth and shrink (ms): the form is removed once it has shrunk back */
const SIZE_MS = 420
/** The closed button's side: its drawing, a pixel of it each of the app's */
const FAB_SIZE = `${FAB_PIXELS * PIXEL}px`
const CLOSE_MS = SIZE_MS
/** How far the open frame ends short of the button's corner (PanelFrame's end-3 bottom-3) */
const BEHIND = 12
/** The open modal's size (px), where there is room for it */
const MODAL_W = 448
const MODAL_H = 704
/** How long "Created …" stays (ms) */
const TOAST_MS = 6000

/** What was made: its panel type (to open it), what to call it ("note") and its name */
type Made = { id: string; panelType: string; label: string; name: string }

/**
 * The floating Create button (bottom right of the page area, over the page and its panes, not in them).
 * Clicked, its frame grows (its borders expand, smoothly) until it is the modal, and its Create label gives way to the
 * form; the button turns into its Cancel, beside Create. Cancel, Esc, or creating something shrinks it back to the button. A click
 * outside decides, as in every draft (CreateModal). After creating, a small note by the button says what was made, with a link to open it.
 */
export default function CreateFab() {
  const [open, setOpen] = useState(false)
  // The modal stays mounted while it shrinks back; a new key each time it opens: a fresh form
  const [mounted, setMounted] = useState(false)
  const [session, setSession] = useState(0)
  const [made, setMade] = useState<Made | null>(null)
  // The tab it opens on, when asked for one (openCreate); else the last one used
  const [kind, setKind] = useState<string | undefined>()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const closeTimer = useTimeout()
  const toastTimer = useTimeout()
  const openLayout = useOpenLayout()
  const inset = usePageInset()
  // The open modal's size (px), from the page area it is in: its form is laid out at it while the frame grows
  const wrapRef = useRef<HTMLDivElement>(null)
  const [openSize, setOpenSize] = useState<{ width: number; height: number } | null>(null)

  const show = useCallback(() => {
    const area = wrapRef.current?.offsetParent
    if (area) setOpenSize({ width: Math.min(MODAL_W, area.clientWidth - 48 - inset) - BEHIND, height: Math.min(MODAL_H, area.clientHeight - 48) - BEHIND })
    closeTimer.clear()
    toastTimer.clear()
    setMade(null)
    setSession((n) => n + 1)
    setMounted(true)
    setOpen(true)
  }, [closeTimer, toastTimer, inset])

  const hide = useCallback(() => {
    setOpen(false)
    closeTimer.set(() => setMounted(false), CLOSE_MS)
  }, [closeTimer])

  // Another Create button asks for it (the Dashboard's big ones: openCreate), maybe on a given tab
  useEffect(
    () =>
      onOpenCreate((asked) => {
        setKind(asked)
        show()
      }),
    [show],
  )

  // Esc closes it (an open menu in it gets the Esc first)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector(':popover-open')) return
      hide()
      buttonRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, hide])

  const onCreated = (m: Made) => {
    hide()
    setMade(m)
    toastTimer.set(() => setMade(null), TOAST_MS)
  }

  return (
    <>
      {/* Bottom right, 24px from the page's edges: the Create button, and the modal it grows into (it keeps its corner) */}
      <div
        ref={wrapRef}
        data-open={open || undefined}
        style={{
          ['--fab' as string]: FAB_SIZE,
          // Open, nearer the corner (its frame ends 12px inside this box)
          insetInlineEnd: `calc(${open ? '0.5rem' : '1.5rem'} + ${inset}px)`,
          width: open ? `min(${MODAL_W}px, calc(100% - 3rem - ${inset}px))` : FAB_SIZE,
          height: open ? `min(${MODAL_H}px, calc(100% - 3rem))` : FAB_SIZE,
        }}
        className={`ui-take-note absolute ${open ? 'bottom-2' : 'bottom-6'} z-[21] transition-[inset-inline-end,bottom,width,height,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none`}
      >
        {made && !open && (
          <p
            role="status"
            data-create-note
            className="absolute end-0 bottom-[calc(100%+0.5rem)] flex w-max max-w-[min(24rem,calc(100vw-2rem))] animate-[labels-in_200ms_ease-out] items-center gap-3 rounded-(--btn-radius) border border-line-strong bg-surface px-3 py-2 text-body shadow-lg"
          >
            <span className="min-w-0 truncate">
              Created {made.label.toLowerCase()} <strong className="font-medium">{made.name}</strong>
            </span>
            <Button variant="underline"
             
              onClick={() => {
                openLayout(single({ type: made.panelType, id: made.id }))
                setMade(null)
              }}
              className="shrink-0 text-highlight"
            >
              Open
            </Button>
          </p>
        )}
        <PanelFrame open={open} art={<FabArt />} label="Create" closeLabel="Cancel" onClose={hide} onPress={() => {
            setKind(undefined)
            show()
          }} buttonRef={buttonRef} controls="create-modal" openSize={openSize} className="size-full">
          {mounted && <CreateModal key={session} kind={kind} active={open} onCreated={onCreated} onCancel={hide} />}
        </PanelFrame>
      </div>
    </>
  )
}
