import type { CSSProperties } from 'react'
import { pixelCorners } from '../../../components/ui/pixel/pixelSquare'
import { PIXEL, scaled } from '../../../styles/pixelUnit'
import { FRAME } from './mapFrame'

/** The sign's wood: the frame's own (mapFrame.ts), its grain and its dark joint along its bottom */
const SIGN = {
  wood: FRAME.wood,
  grainDark: FRAME.grainDark,
  grainLight: FRAME.grainLight,
  bottom: FRAME.joint,
} as const

/** One pixel of the sign (px) */
const U = PIXEL
/** Its name's rows are 24px high; the wood goes this far past them above and below (px): one row makes the sign 37px high */
const PAD_Y = 3.5
/** A nail's side, in pixels */
const NAIL = 4
/** Between a nail and the sign's end, and between it and the name (px) */
const GAP = 6

/**
 * A map card's name on a little wooden plank in pixel art, in the frame's wood (mapFrame.ts): a dark outline with its corners cut by a
 * pixel, its wood (a light top row, grain streaks, a dark bottom row), a nail at each end, the name centred in the pixel font, bone-pale with a dark
 * shadow. As wide as its name, up to its `className`'s max width: a longer name takes a second row (no third). It hangs where the card puts it.
 * It carries `data-card-title-box` and its name `data-card-title`, like every card's title.
 */
export default function WoodSign({ title, className = '', style }: { title: string; className?: string; style?: CSSProperties }) {
  const outline: CSSProperties = { padding: U, backgroundColor: FRAME.outline, clipPath: pixelCorners(2), ['--pixel-square' as string]: `${U}px` }
  const wood: CSSProperties = {
    gap: GAP,
    // (past its spacing: its outline and its nails are a px smaller than the sign was first drawn with)
    paddingBlock: PAD_Y + 1,
    paddingInline: GAP + 2,
    backgroundColor: SIGN.wood,
    // grain: streaks along the plank on its middle rows, of different lengths and spacings so they do not line up
    backgroundImage: [
      `linear-gradient(90deg, ${SIGN.grainDark} 0 ${scaled(5) * U}px, transparent 0)`,
      `linear-gradient(90deg, ${SIGN.grainLight} 0 ${scaled(3) * U}px, transparent 0)`,
      `linear-gradient(90deg, ${SIGN.grainDark} 0 ${scaled(2) * U}px, transparent 0)`,
    ].join(', '),
    backgroundSize: `${scaled(14) * U}px ${U}px, ${scaled(11) * U}px ${U}px, ${scaled(9) * U}px ${U}px`,
    backgroundPosition: `${scaled(2) * U}px ${scaled(2) * U}px, ${scaled(7) * U}px ${U}px, ${scaled(4) * U}px ${scaled(3) * U}px`,
    backgroundRepeat: 'repeat-x',
    boxShadow: `inset 0 ${U}px 0 ${SIGN.grainLight}, inset 0 -${U}px 0 ${SIGN.bottom}`,
  }
  const nail: CSSProperties = { width: NAIL * U, height: NAIL * U, backgroundColor: FRAME.nail, boxShadow: `inset ${U}px ${U}px 0 ${FRAME.nailLight}`, flex: 'none' }
  return (
    <div data-card-title-box className={`min-w-0 ${className}`} style={{ ...outline, ...style }}>
      <div className="flex min-w-0 items-center" style={wood}>
        <span aria-hidden style={nail} />
        <span
          data-card-title
          className="max-h-12 min-w-0 flex-1 overflow-hidden text-center font-(family-name:--font-pixel) text-[24px] leading-6 font-medium text-balance wrap-anywhere"
          style={{ color: FRAME.paperLight, textShadow: `0 2.5px 0 #000` }}
        >
          {title}
        </span>
        <span aria-hidden style={nail} />
      </div>
    </div>
  )
}
