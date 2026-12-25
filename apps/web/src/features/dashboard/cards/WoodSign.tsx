import type { CSSProperties } from 'react'
import { pixelCorners } from '../../../components/ui/pixel/pixelSquare'
import type { PlainIcon } from '../../../components/ui/icons/IconSlot'
import { PIXEL, scaled, units } from '../../../styles/pixelUnit'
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
/** Its rows of wood (with its outline, the sign is 30px high), and a nail's side, in pixels */
const ROWS = units(30) - 2
const NAIL = scaled(2)
/** Between its parts (px): what is left of 60px, so the sign is as wide as its name and 60px more, its icon and the room for it, whatever the pixel */
const GAP = (60 - 2 * U * (2 + NAIL)) / 4

/**
 * A map card's name on a little wooden plank in pixel art, in the frame's wood (mapFrame.ts): a dark outline with its corners cut by a
 * pixel, ROWS rows of wood (a light top row, grain streaks across the middle, a dark bottom row), a nail at each end, the name centred in
 * the pixel font (its icon at its left, balanced by as much room at its right), bone-pale with a dark shadow. As wide as its name (up to its `className`'s max width); it hangs where the card puts it.
 * It carries `data-card-title-box` and its name `data-card-title`, like every card's title.
 */
export default function WoodSign({ title, icon: Icon, className = '', style }: { title: string; icon: PlainIcon; className?: string; style?: CSSProperties }) {
  const outline: CSSProperties = { padding: U, backgroundColor: FRAME.outline, clipPath: pixelCorners(1), ['--pixel-square' as string]: `${U}px` }
  const wood: CSSProperties = {
    height: ROWS * U,
    gap: GAP,
    paddingInline: U,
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
        <span aria-hidden className="flex shrink-0" style={{ color: FRAME.paperLight }}>
          <Icon className="size-3.5" />
        </span>
        <span
          data-card-title
          className="min-w-0 flex-1 truncate text-center font-(family-name:--font-pixel) text-[15px] leading-none font-medium"
          style={{ color: FRAME.paperLight, textShadow: `0 2.5px 0 #000` }}
        >
          {title}
        </span>
        {/* as wide as the icon, so the name sits in the middle */}
        <span aria-hidden className="size-3.5 shrink-0" />
        <span aria-hidden style={nail} />
      </div>
    </div>
  )
}
