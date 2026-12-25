import type { CSSProperties } from 'react'
import { PIXEL } from '../../styles/pixelUnit'
import { DRAWN_PIXEL, FINER, SKY_RATIO } from './nightBackdrop'
import { DESK_PALETTE, DESK_SPRITES, type DeskSpriteName } from './deskProps'

/** Half the width of what each prop sits beside (rem): the note input and the Create buttons, or the rows of cards under them. A prop
 *  sits just outside it, or at the page's edge if the page is narrow */
const HALF = { input: 27, cards: 32.5 } as const
/** How far the props stay from that middle (px) */
const GAP = 48
/** How strongly they show: faint, so they stay in the background like things in the dark at the desk's edges */
const OPACITY = 0.45

type Prop = {
  name: DeskSpriteName
  side: 'left' | 'right'
  /** what it sits beside (HALF); none: it lies at the page's edge (`past`) */
  beside?: keyof typeof HALF
  /** only on very wide screens (2xl), where what is in the middle leaves room for it */
  wide?: boolean
  /** px down from where the sky picture ends (the table, below the horizon) */
  top: number
  /** px past the page's edge it may go (it is cut there): the map's corner peeks in from off the desk; negative, that far in from it */
  past?: number
  /** how far it stays from what it sits beside (px), if not GAP */
  gap?: number
  /** a candle's own small glow round its flame */
  glow?: boolean
}

// Where each lies on the table: the candle beside the Create buttons, its foot level with theirs; lower down, the map's corner on the left
// and a sundial on the right, each half off the page
const PROPS = {
  dashboard: [
    { name: 'candle', side: 'left', beside: 'input', top: -50, gap: 130, glow: true },
    { name: 'map', side: 'left', beside: 'cards', wide: true, top: 470, past: 110 },
    { name: 'sundial', side: 'right', beside: 'cards', wide: true, top: 520, past: 30 },
  ],
} satisfies Record<string, Prop[]>

export type DeskPropsSet = keyof typeof PROPS

/** A sprite with twice the pixels each way, its slanted edges smoothed as pixel art's are (Scale2x: a corner takes its neighbours' colour where they agree) */
function doubled(rows: readonly string[]): string[] {
  const at = (x: number, y: number) => rows[Math.min(rows.length - 1, Math.max(0, y))][Math.min(rows[0].length - 1, Math.max(0, x))]
  return rows.flatMap((row, y) => {
    let [upper, lower] = ['', '']
    for (let x = 0; x < row.length; x++) {
      const [up, left, right, down, own] = [at(x, y - 1), at(x - 1, y), at(x + 1, y), at(x, y + 1), row[x]]
      const mixed = up !== down && left !== right
      upper += (mixed && left === up ? left : own) + (mixed && up === right ? right : own)
      lower += (mixed && left === down ? left : own) + (mixed && down === right ? right : own)
    }
    return [upper, lower]
  })
}

/** A sprite, drawn in pixels of DRAWN_PIXEL px, in the app's: as big on screen */
function finer(rows: readonly string[]): readonly string[] {
  if (FINER === 1) return rows
  const big = doubled(doubled(rows))
  const [w, h] = [Math.round(rows[0].length * FINER), Math.round(rows.length * FINER)]
  const from = (n: number, to: number, of: number) => Math.floor(((n + 0.5) * of) / to)
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => big[from(y, h, big.length)][from(x, w, big[0].length)]).join(''))
}

/** One prop as an SVG, its pixels crisp, with a hard pixel shadow on the table down and to its right */
function Sprite({ name }: { name: DeskSpriteName }) {
  const rows = finer(DESK_SPRITES[name])
  const w = rows[0].length
  const h = rows.length
  const rects: { x: number; y: number; width: number; color: string }[] = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const letter = row[x]
      let end = x
      while (end + 1 < row.length && row[end + 1] === letter) end++
      if (DESK_PALETTE[letter]) rects.push({ x, y, width: end - x + 1, color: DESK_PALETTE[letter] })
      x = end + 1
    }
  })
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w * PIXEL}
      height={h * PIXEL}
      shapeRendering="crispEdges"
      style={{ filter: `drop-shadow(${DRAWN_PIXEL * 2}px ${DRAWN_PIXEL * 2}px 0 rgb(0 0 0 / 0.35))`, overflow: 'visible' }}
    >
      {rects.map((r) => (
        <rect key={`${r.x}:${r.y}`} x={r.x} y={r.y} width={r.width} height={1} fill={r.color} />
      ))}
    </svg>
  )
}

/**
 * Things lying on the Dashboard's desk in its margins (deskProps.ts): a candle with its own small glow,
 * the corner of an old map and a bronze sundial coming in from off the page. Behind the content and faint; only on wide
 * screens (lg; those beside the cards 2xl), where there is room beside the middle; the page (NightBackdrop) cuts what goes past its edges. Part of NightBackdrop.
 */
export default function DeskProps({ set = 'dashboard' }: { set?: DeskPropsSet }) {
  return (
    // As wide as the page and as tall as the sky picture (NightBackdrop), so the props' `top` is measured from where the table begins
    <div className="absolute inset-x-0 top-0 hidden lg:block" style={{ aspectRatio: String(SKY_RATIO), opacity: OPACITY }}>
      {(PROPS[set] as Prop[]).map(({ name, side, beside, wide, top, past = 0, gap = GAP, glow }) => {
        const width = DESK_SPRITES[name][0].length * DRAWN_PIXEL
        const edge = beside && !past ? `max(12px, calc(50% - ${HALF[beside]}rem - ${gap + width}px))` : `${-past}px`
        const style: CSSProperties = { top: `calc(100% + ${top}px)`, [side]: edge }
        return (
          // the wide ones only on very wide screens (2xl): on narrower ones the cards would cover them
          <div key={name} className={`absolute ${wide ? 'hidden 2xl:block' : ''}`} style={style}>
            {glow && (
              <div
                className="absolute"
                style={{
                  left: width / 2 - 160,
                  top: 3 * DRAWN_PIXEL - 160,
                  width: 320,
                  height: 320,
                  backgroundImage: 'radial-gradient(circle, rgb(255 190 100 / 0.22), rgb(255 170 80 / 0.07) 40%, transparent 70%)',
                }}
              />
            )}
            <div className="relative">
              <Sprite name={name} />
            </div>
          </div>
        )
      })}
    </div>
  )
}
