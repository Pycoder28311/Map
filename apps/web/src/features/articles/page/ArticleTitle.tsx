import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import TitleInput from '../../../components/ui/fields/TitleInput'
import { measureText } from '../../../lib/measureText'
import { TITLE_MAX } from './pageConfig'

type Props = {
  /** The title it opens on (not followed afterwards) */
  start: string
  /** A reader's page: shown, not changed */
  readOnly: boolean
  /** The editor's placeholder (a reader's empty title says "Untitled article") */
  placeholder: string
  autoFocus: boolean
  onChange: (title: string) => void
}

/** The ribbon's pixels (px): its folds and its tail are drawn in steps of this */
const PX = 3
/** The ribbon's height (px): the title input (TitleInput xl, h-14) and 2px above and below it */
const HEIGHT = 20 * PX
/** Its outline's thickness (px) */
const BORDER = PX
/** The left end sticks out this far past the frame (its border included), and its back goes this far down to the frame's edge (px) */
const FOLD_OUT = 7 * PX
const FOLD_DOWN = 5 * PX
/** The frame's border (ArticleBody's FRAME), which the ribbon crosses on its way out (px) */
const FRAME_BORDER = 2
/** How deep the swallowtail is cut into its right end (px) */
const NOTCH = 5 * PX
/** The ribbon: silver cloth, lit along its top and in shade along its bottom, with one thick gold outline */
const RIBBON = {
  cloth: '#c6c9cf',
  light: '#e4e6ea',
  low: '#a6aab2',
  gold: '#d0a544',
  /** its back, seen where it folds */
  back: '#686c78',
  text: '#22242b',
  placeholder: '#646873',
  /** the light under the letters, as if pressed into it */
  shade: '#e8eaee',
} as const
const CLOTH = `linear-gradient(${RIBBON.light} 0 ${PX}px, ${RIBBON.cloth} 0 calc(100% - ${2 * PX}px), ${RIBBON.low} 0)`

/** The ribbon's shape: straight at its left (it comes from behind the frame there), a swallowtail cut into its right end, in pixel steps */
function ribbonShape() {
  const steps = HEIGHT / 2 / PX
  // how far in from the right the ribbon is cut, k pixels from the top (and the same from the bottom)
  const cut = (k: number) => Math.round((k * NOTCH) / PX / (steps - 1)) * PX
  const rows = [...Array(steps).keys(), ...[...Array(steps).keys()].reverse()]
  const right = rows.flatMap((k, row) => [`calc(100% - ${cut(k)}px) ${row * PX}px`, `calc(100% - ${cut(k)}px) ${(row + 1) * PX}px`])
  return `polygon(0 0, ${right.join(', ')}, 0 ${HEIGHT}px)`
}
const SHAPE = ribbonShape()
/**
 * The ribbon's back under its left end, going behind the frame: a triangle in pixel steps, its long side running down from the ribbon's
 * outer corner to the frame's edge, its upright side lying on that edge
 */
const FOLD_SHAPE = `polygon(${[...Array((FOLD_OUT + BORDER) / PX).keys()]
  .flatMap((k) => {
    const y = Math.round(((k + 1) * FOLD_DOWN) / (FOLD_OUT + BORDER)) * PX
    return [`${k * PX}px ${y}px`, `${(k + 1) * PX}px ${y}px`]
  })
  .join(', ')}, ${FOLD_OUT + BORDER}px 0, 0 0)`
/** The thick gold outline all round its shape, and the shadow under it */
const OUTLINE = `${[`${BORDER}px 0`, `-${BORDER}px 0`, `0 ${BORDER}px`, `0 -${BORDER}px`].map((at) => `drop-shadow(${at} 0 ${RIBBON.gold})`).join(' ')} drop-shadow(0 ${PX}px 0 rgb(0 0 0 / 0.35))`

/**
 * The title on a silver cloth ribbon (a banner) that comes from behind the text box: its left end sticks out past the box's edge, its darker
 * back folding under it to that edge; the title on it where the text begins; its right end is a swallowtail. A thick gold outline round it, the cloth
 * in shade along its bottom. As wide as the title's words
 */
export default function ArticleTitle({ start, readOnly, placeholder, autoFocus, onChange }: Props) {
  const [title, setTitle] = useState(start)
  // The input is as wide as its words: measured in the font it has now (it grows to a heading once there is text), a few px for the caret
  const input = useRef<HTMLInputElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  const shown = title || (readOnly ? 'Untitled article' : 'Title')
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    const measure = () => {
      const css = getComputedStyle(el)
      setWidth(Math.ceil(measureText(`${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`, shown)) + 6)
    }
    measure()
    // Again once its size has changed (it grows to a heading as it gets focus or text: a short transition) and once the fonts are in
    const late = window.setTimeout(measure, 250)
    void document.fonts?.ready.then(measure)
    el.addEventListener('transitionend', measure)
    return () => {
      window.clearTimeout(late)
      el.removeEventListener('transitionend', measure)
    }
  }, [shown])
  // Back over the page's left padding (an editor's has room for the sections' ⠿) and the frame's border, then out past it; the title
  // stays where the text begins
  const pad = (readOnly ? 16 : 44) + FRAME_BORDER + FOLD_OUT
  return (
    <div className="relative flex min-w-0 max-w-full" style={{ marginBottom: FOLD_DOWN + BORDER, marginLeft: -pad, paddingRight: BORDER }}>
      <div aria-hidden className="absolute" style={{ left: -BORDER, top: HEIGHT + BORDER, width: FOLD_OUT + BORDER, height: FOLD_DOWN, background: RIBBON.back, clipPath: FOLD_SHAPE }} />
      <div className="relative flex min-w-0 max-w-full" style={{ filter: OUTLINE }}>
        <div aria-hidden className="absolute inset-0" style={{ background: CLOTH, clipPath: SHAPE }} />
        <div
          className="relative flex min-w-0 max-w-full items-center"
          style={
            {
              height: HEIGHT,
              paddingLeft: pad,
              paddingRight: NOTCH + 24,
              // (Tailwind's text-fg reads --fg itself: colors.css's @theme is inline)
              '--fg': RIBBON.text,
              '--fg-subtle': RIBBON.placeholder,
              textShadow: `0 2px 0 ${RIBBON.shade}`,
            } as CSSProperties
          }
        >
          <TitleInput
            size="xl"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              onChange(e.target.value)
            }}
            placeholder={readOnly ? 'Untitled article' : placeholder}
            aria-label="Title"
            maxLength={TITLE_MAX}
            readOnly={readOnly}
            autoFocus={autoFocus}
            ref={input}
            // As wide as what is in it (measured in its own font; the placeholder while empty)
            style={width ? { width } : undefined}
            // In the headings' font, as the Dashboard's titles (RowHeader)
            className="min-w-0 max-w-full font-heading! font-extrabold!"
          />
        </div>
      </div>
    </div>
  )
}
