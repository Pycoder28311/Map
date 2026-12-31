import type { DraggableAttributes } from '@dnd-kit/core'
import { DragBarIcon, EnlargeIcon, UnlinkIcon } from '../../components/ui/icons/icons'
import IconButton from '../../components/ui/buttons/IconButton'
import { FLOAT, ROUNDER } from '../board/floating'

/**
 * The grip that drags the panel (from dnd-kit's useDraggable, in Pane): the dragged node and the
 * keyboard's activator. Its pointer presses reach the pane's listeners (data-drag-handle lets them start a drag).
 */
export type PaneGrip = {
  setRef: (el: HTMLElement | null) => void
  attributes: DraggableAttributes
}

type Props = {
  grip: PaneGrip
  onDetach: () => void
  onFullPage: () => void
}

// touch-none: on touch screens, dragging the grip moves the panel instead of scrolling the page
const GRIP = 'touch-none cursor-grab active:cursor-grabbing'

// As the map editor's tool buttons (board/ToolPanel): square, as tall as the bar, a big icon
const BIG = 'relative h-full! aspect-square! rounded-(--tool-radius)! [&>svg]:size-6!'

/**
 * A panel's actions in a bar floating at its top centre, over the content: the grip (drag it onto another panel), Detach, Full page.
 * It looks as the map editor's tool panel (FLOAT, ROUNDER: board/floating.ts; ui-flat-hover: square buttons, as inside BoardEditor)
 */
export default function PaneIsland({ grip: { setRef, attributes }, onDetach, onFullPage }: Props) {
  return (
    <div className={`ui-flat-hover absolute top-3 left-1/2 z-10 flex h-12.5 -translate-x-1/2 items-center ${FLOAT} ${ROUNDER}`}>
      <IconButton
        ref={setRef}
        icon={DragBarIcon}
        label="Move (drag onto another panel)"
        {...attributes}
        data-drag-handle
        className={`${BIG} ${GRIP}`}
      />
      <IconButton icon={UnlinkIcon} label="Detach" className={BIG} onClick={onDetach} />
      <IconButton icon={EnlargeIcon} label="Full page" className={BIG} onClick={onFullPage} />
    </div>
  )
}
