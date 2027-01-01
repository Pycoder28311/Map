import type { ReactNode, Ref } from 'react'
import IconSlot, { type ButtonIcon } from '../icons/IconSlot'
import { CloseIcon } from '../icons/icons'
import { buttonClass } from './buttonStyles'

type Props = {
  /** Open: the frame holds `children` (the caller sizes the frame); closed: it is a button saying `label` */
  open: boolean
  icon?: ButtonIcon
  /** A drawing that is the whole closed button, instead of the gold square and its icon */
  art?: ReactNode
  label: string
  /** Pressing the closed button */
  onPress: () => void
  buttonRef?: Ref<HTMLButtonElement>
  /** Open, the button turns into a plain one with this word, in the frame's corner: it closes */
  closeLabel: string
  onClose: () => void
  /** The id of what the button opens */
  controls?: string
  /** What the open frame holds. Stays mounted while it fades out (the caller unmounts it when it's gone) */
  children?: ReactNode
  /** The open frame's size (px): what it holds is laid out at this size from the start, so nothing in it moves while the frame grows */
  openSize?: { width: number; height: number } | null
  className?: string
}

/**
 * The big Panel button (a gold square in Venom's look, a soft shadow under it, only its icon) that grows into what it opens: the
 * floating Create button, whose frame expands to the modal (features/create/CreateFab.tsx) and shrinks back to the button. It fills
 * the box its caller sizes. Only for that: buttons.test.ts fails if anything else uses it.
 */
export default function PanelFrame({ open, icon, art, label, onPress, closeLabel, onClose, buttonRef, controls, children, openSize, className = '' }: Props) {
  return (
    <div data-open={open || undefined} className={`ui-btn ui-btn-venom ui-btn-gold ui-btn-panel ${art ? 'ui-btn-art' : ''} relative cursor-auto p-0 ${className}`}>
      {/* Open: the frame a note's modal has (styles/modalFrame.css, without its diamonds), fading in as it grows; inside it, in the body
          font, what it holds: laid out at its final size in the frame's corner and clipped to the frame */}
      <div
        style={{ fontFamily: 'var(--font-sans)', fontWeight: 400, letterSpacing: 'normal', textShadow: 'none', lineHeight: 'normal' }}
        className={`ui-modal-frame ui-modal-frame-plain absolute start-0 top-0 bg-note text-start text-fg transition-opacity motion-reduce:transition-none ${
          open ? 'end-3 bottom-3 opacity-100 shadow-xl duration-200' : 'pointer-events-none end-0 bottom-0 opacity-0 delay-200 duration-200'
        }`}
      >
        <div className="absolute inset-0 overflow-hidden">
          <div
            style={openSize ?? undefined}
            className={`absolute end-0 bottom-0 transition-[opacity,translate] motion-reduce:transition-none ${openSize ? '' : 'size-full'} ${
              open ? 'translate-y-0 opacity-100 delay-150 duration-300' : 'translate-y-2 opacity-0 duration-150'
            }`}
          >
            {children}
          </div>
        </div>
      </div>
      {/* The button. Closed: over the whole frame. Open: it turns into a plain Cancel (a pixelised background while hovered) in the frame's
          corner, beside what the frame holds there, its drawing shrinking away (styles/buttons.css, .ui-fab-art). After the frame in the
          page, so Tab reaches it after what the frame holds */}
      <button
        ref={buttonRef}
        type="button"
        onClick={open ? onClose : onPress}
        aria-expanded={open}
        aria-controls={controls}
        aria-label={open ? closeLabel : label}
        title={open ? closeLabel : label}
        data-panel-button
        // (closed, in its corner at its own size: it does not stretch as the frame grows. From one to the other it moves and changes size
        // smoothly: styles/buttons.css, [data-panel-button])
        className={`${
          open
            ? buttonClass('underline', 'green', 'ui-quiet absolute! end-7 bottom-3.5 z-10 h-[42px]! w-[7.25rem] justify-center p-0!')
            : 'absolute end-0 bottom-0 z-10 flex size-(--fab) cursor-pointer items-center justify-center gap-3'
        }`}
      >
        {/* Only its icon: the label is its name */}
        {art ?? (icon && !open && <IconSlot icon={icon} className="size-10 shrink-0" />)}
        {open && (
          <span className="relative flex animate-[labels-in_300ms_ease-out_180ms_both] items-center gap-2 motion-reduce:animate-none">
            <CloseIcon aria-hidden className="size-4" />
            {closeLabel}
          </span>
        )}
      </button>
    </div>
  )
}
