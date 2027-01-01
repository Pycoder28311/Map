import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { FullscreenIcon, ExitFullscreenIcon } from '../../components/ui/icons/icons'
import IconButton from '../../components/ui/buttons/IconButton'
import HoverInfo, { TIP_DELAY } from '../../components/ui/overlays/HoverInfo'
import { keepFocus } from '../../lib/keepFocus'
import { useFocusMode } from './FocusMode'

/**
 * Zoom (the navbar's last button): focus mode hides the navbar and the sidebar, so the page fills the
 * window. The button itself stays where it was, floating over the page with the same look it has in the navbar; click it (or
 * Esc) to bring them back.
 */
export default function ZoomButton() {
  const { on, at, turnOn, turnOff } = useFocusMode()
  const ref = useRef<HTMLButtonElement>(null)

  return (
    <>
      <span className="inline-flex">
        <HoverInfo title="Focus" text="Hides the navbar and the sidebar, so the page fills the window." side="bottom" delay={TIP_DELAY}>
          <IconButton
            ref={ref}
            icon={FullscreenIcon}
            bigIcon
            label="Focus: hide the navbar and sidebar"
            // (the focus of a click would open the tip again)
            onMouseDown={keepFocus}
            onClick={() => ref.current && turnOn(ref.current.getBoundingClientRect())}
            className="dash-icon"
          />
        </HoverInfo>
      </span>
      {on &&
        at &&
        createPortal(
          <IconButton
            icon={ExitFullscreenIcon}
            bigIcon
            label="Leave focus: show the navbar and sidebar (Esc)"
            onClick={turnOff}
            style={{ left: at.left, top: at.top, width: at.width, height: at.height }}
            className="dash-icon fixed z-40"
          />,
          document.body,
        )}
    </>
  )
}
