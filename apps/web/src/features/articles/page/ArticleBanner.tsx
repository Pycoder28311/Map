import { useRef, useState, type DragEvent } from 'react'
import sky from '../../../assets/dashboard-sky.jpg'
import Button from '../../../components/ui/buttons/Button'
import { SKY_DIM } from '../../dashboard/nightBackdrop'
import { BANNER_HEIGHT } from './pageConfig'
import { useLoading } from '../../../components/ui/loading/Loading'

/** The banner's pixels (px): at its foot, where the body begins, it breaks up into pixels of this size */
const PX = 3
/** How tall that band is, in its pixels: the picture thins out over it, more of them gone the further down, none left at its foot */
const ROWS = 5
/** How wide the band's pattern is before it repeats across the banner, in pixels */
const COLS = Math.round(320 / PX)
/**
 * The band at the banner's foot as a mask: a grid of pixels, each kept or not, fewer kept row by row going down (a random pattern, the same every
 * time, so the picture crumbles into the body rather than ending at a line)
 */
function pixelFade() {
  let seed = 11
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const rects: string[] = []
  for (let y = 0; y < ROWS; y++) {
    const keep = 1 - (y + 0.5) / ROWS
    for (let x = 0; x < COLS; x++) if (next() < keep) rects.push(`<rect x='${x}' y='${y}' width='1' height='1'/>`)
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${COLS}' height='${ROWS}' shape-rendering='crispEdges'>${rects.join('')}</svg>`
  const band = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  const height = ROWS * PX
  // solid down to the band, then the band repeated across
  return {
    maskImage: `linear-gradient(#000, #000), ${band}`,
    maskSize: `100% calc(100% - ${height}px), ${COLS * PX}px ${height}px`,
    maskPosition: 'top, bottom left',
    maskRepeat: 'no-repeat, repeat-x',
    WebkitMaskImage: `linear-gradient(#000, #000), ${band}`,
    WebkitMaskSize: `100% calc(100% - ${height}px), ${COLS * PX}px ${height}px`,
    WebkitMaskPosition: 'top, bottom left',
    WebkitMaskRepeat: 'no-repeat, repeat-x',
  } as const
}
const FADE = pixelFade()
/** How far (px) the banner's box goes on under the body's first row, past where its place ends: about the middle of the band is on that line */
const REACH = (ROWS * PX) / 2

type Props = {
  /** The banner's address, or none (the default picture shows, and nothing is saved) */
  image: string | null
  onChange: (image: string | null) => void
  /** Stores a picture and answers its address */
  onUploadImage: (file: File) => Promise<string>
  onUploadError: (error: unknown) => void
  /** Only shown (a reader's page): no Add, Replace or Remove */
  readOnly?: boolean
}

/**
 * The picture across the top of an article's page, as wide as the box it is in; at its foot, where the body begins, it breaks up into pixels,
 * fewer and fewer going down. Without one of its own: the Dashboard's night sky, as dark as there, its lower part (the two castles). At its bottom
 * right, Change image (and Remove, for its own), faint; a picture dropped on it is put there too.
 */
export default function ArticleBanner({ image, onChange, onUploadImage, onUploadError, readOnly = false }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  useLoading(busy)
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await onUploadImage(file))
    } catch (error) {
      onUploadError(error)
    } finally {
      setBusy(false)
    }
  }
  const drop = (e: DragEvent) => {
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    void upload(file)
  }
  const picture = (
    <div style={{ height: `calc(${BANNER_HEIGHT} + ${REACH}px)` }}>
      <img src={image ?? sky} alt="" style={image ? FADE : { ...FADE, filter: `brightness(${1 - SKY_DIM})` }} className={`size-full object-cover ${image ? '' : 'object-[50%_88%]'}`} />
    </div>
  )
  if (readOnly) {
    return (
      <div className="relative" style={{ marginBottom: -REACH }}>
        {picture}
      </div>
    )
  }
  const change = image ? 'Replace banner image' : 'Add banner image'
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={drop} className="group/banner relative" style={{ marginBottom: -REACH }}>
      {picture}
      {/* At its bottom right, over the folders' row (z-20): faint words, a faint background with a shade along its bottom once pointed at */}
      <div className="article-banner-tools absolute end-2 z-20 flex gap-1" style={{ bottom: REACH + 4 }}>
        <Button variant="underline" size="sm" className="ui-quiet article-banner-btn" aria-label={change} disabled={busy} onClick={() => picker.current?.click()}>
          {busy ? 'Uploading…' : 'Change image'}
        </Button>
        {image && (
          <Button variant="underline" size="sm" className="ui-quiet article-banner-btn" aria-label="Remove banner image" onClick={() => onChange(null)}>
            Remove
          </Button>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          void upload(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}
