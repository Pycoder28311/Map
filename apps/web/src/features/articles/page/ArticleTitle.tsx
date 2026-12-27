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
/** How far the ribbon goes down where it folds round an edge (px): the frame's at its left, its own end at its right */
const FOLD = 4 * PX
/** The tail behind its right end: how far it comes out from under it, and how deep the swallowtail cut into it is (px) */
const TAIL = 11 * PX
const NOTCH = 5 * PX
/** The ribbon: silver cloth, lit along its top and in shade along its bottom, with one thick gold outline */
const RIBBON = {
  cloth: '#c6c9cf',
  light: '#e4e6ea',
  low: '#a6aab2',
  /** its tail, in the shade of the part in front */
  tail: '#9296a0',
  outline: '#d0a544',
  /** its back, seen where it folds */
  back: '#4b4e57',
  text: '#22242b',
  placeholder: '#646873',
  /** the light under the letters, as if pressed into it */
  shade: '#e8eaee',
} as const
const CLOTH = `linear-gradient(${RIBBON.light} 0 ${PX}px, ${RIBBON.cloth} 0 calc(100% - ${2 * PX}px), ${RIBBON.low} 0)`

/** The tail's shape: a swallowtail cut into its right end, in pixel steps */
function tailShape() {
  const steps = HEIGHT / 2 / PX
  // the row k pixels from the top (and the same from the bottom) is cut this far in from the right
  const cut = (k: number) => `calc(100% - ${Math.round((k * NOTCH) / PX / (steps - 1)) * PX}px)`
  const pts = ['0 0']
  for (let k = 0; k < steps; k++) pts.push(`${cut(k)} ${k * PX}px`, `${cut(k)} ${(k + 1) * PX}px`)
  for (let k = steps - 1; k >= 0; k--) pts.push(`${cut(k)} ${HEIGHT - (k + 1) * PX}px`, `${cut(k)} ${HEIGHT - k * PX}px`)
  pts.push('0 100%')
  return `polygon(${pts.join(', ')})`
}
const TAIL_SHAPE = tailShape()
/** The ribbon's back under its left end, going round the frame's edge: a pixel staircase. The one under its right end is this, mirrored */
const FOLD_SHAPE = `polygon(${[...Array(FOLD / PX).keys()].flatMap((k) => [`${k * PX}px ${k * PX}px`, `${k * PX}px ${(k + 1) * PX}px`]).join(', ')}, ${FOLD}px ${FOLD}px, ${FOLD}px 0)`
/** The outline all round a part's shape */
const GOLD = `drop-shadow(${BORDER}px 0 0 ${RIBBON.outline}) drop-shadow(-${BORDER}px 0 0 ${RIBBON.outline}) drop-shadow(0 ${BORDER}px 0 ${RIBBON.outline}) drop-shadow(0 -${BORDER}px 0 ${RIBBON.outline})`
/** and the shadow under it */
const OUTLINE = `${GOLD} drop-shadow(0 ${PX}px 0 rgb(0 0 0 / 0.35))`

/**
 * The title on a silver cloth ribbon (a banner) that comes in from the left: out from the text box's frame, its back showing where it folds round
 * the frame's edge, the title on it where the text begins; at its right end it folds behind itself and comes out again, lower and in shade, as a
 * short tail. A thick gold outline round it. As wide as the title's words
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
  // It starts at the box's inner edge: back over the page's left padding (an editor's has room for the sections' ⠿), the title where the text begins
  const [pull, pad] = readOnly ? ['-ms-4', 'ps-4'] : ['-ms-11', 'ps-11']
  return (
    <div className={`relative isolate flex min-w-0 max-w-full ${pull}`} style={{ marginBottom: FOLD, paddingRight: TAIL + BORDER }}>
      <div aria-hidden className="absolute left-0" style={{ top: HEIGHT, width: FOLD, height: FOLD, background: RIBBON.back, clipPath: FOLD_SHAPE }} />
      {/* The tail, behind the ribbon's end: it starts a fold in from it, a fold lower, and the ribbon's back joins the two */}
      <div aria-hidden className="absolute -z-10" style={{ top: FOLD, right: BORDER, width: TAIL + FOLD, height: HEIGHT, filter: OUTLINE }}>
        <div className="size-full" style={{ background: RIBBON.tail, clipPath: TAIL_SHAPE }} />
      </div>
      <div aria-hidden className="absolute -scale-x-100" style={{ top: HEIGHT, right: TAIL + BORDER, width: FOLD, height: FOLD, background: RIBBON.back, clipPath: FOLD_SHAPE }} />
      <div className="relative flex min-w-0 max-w-full" style={{ filter: OUTLINE }}>
        <div
          className={`flex min-w-0 max-w-full items-center ${pad}`}
          style={
            {
              height: HEIGHT,
              paddingRight: 24,
              background: CLOTH,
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
