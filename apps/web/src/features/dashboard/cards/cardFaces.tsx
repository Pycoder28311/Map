import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { NoImageIcon } from '../../../components/ui/icons/icons'
import ButtonLook from '../../../components/ui/buttons/ButtonLook'
import { cornerCut, dogEar, noteSheet, PAPER_STAINS, paperOutline, pixelOutline, sheetInk } from '../../../components/ui/pixel/paperSheet'
import type { AnyResource } from '../../../resources/types'
import type { Entry } from '../../../lib/resource/reorder'
import { PIXEL, units } from '../../../styles/pixelUnit'
import { NOTE_FOLD } from './CardMenu'
import { CARD_SIZE } from './cardStyles'
import { BOOK, BOOK_FRAME, BOOK_SIZE, BOOK_TITLE, bookAt } from './book'
import BookArt from './BookArt'
import PixelRects from './PixelRects'
import { BOTTOM_PLANK_MIDDLE, FRAME_PIXELS, FRAME_SIZE, MAP_INSET, paperMarks, paperPixels } from './mapFrame'
import { FOLDER, FOLDER_SIZE, FOLDER_TAB, FOLDER_TRAY, folderPixels } from './folderArt'
import FolderFace from './FolderFace'
import MapPreview from './MapPreview'
import WoodSign from './WoodSign'
import { DAY_MONTH } from '../../../lib/dates'

/** The picture of an item's card: the first one of its text (when the item has its `content`: a list gives only the preview), else its Info box's picture or its banner (an article) */
function firstImage(item: CardItem): string | null {
  const html = typeof item.content === 'string' ? item.content : ''
  // Else an article's Info box picture, or its banner (a list item has its Info box, not its text)
  const infobox = item.infobox as { banner?: string | null; image?: string | null } | undefined
  return /<img\b[^>]*\bsrc="([^"]+)"/i.exec(html)?.[1] ?? infobox?.image ?? infobox?.banner ?? null
}

/** A plain card's sheet: the take-a-note box's (features/notes/QuickCreate.tsx), its worn edge, dog-ear and colours, in the cards' pixel */
const PX = PIXEL
const FOLD = units(16) * PX
/** The sheet starts this far in (px): its outline, drawn round it, reaches as far out as one of 2px round the card */
const SHEET_IN = Math.max(0, PX - 2)
const SHEET = noteSheet()
const SHEET_LOOK = {
  clipPath: paperOutline({ px: PX, fold: FOLD, seed: 11, across: 25, down: 25 }),
  backgroundColor: SHEET.bg,
  backgroundImage: PAPER_STAINS,
  boxShadow: SHEET.edge,
  color: SHEET.fg,
  ...sheetInk(SHEET),
} as CSSProperties

/** With a ⋯ (CardMenu), the corner folds down further while the card is pointed at, the ⋯ on its back (always, on a touch screen) */
const FOLD_OPEN = NOTE_FOLD * PX
const FOLDS = { '--cut': cornerCut(PX, FOLD_OPEN) } as CSSProperties
const CUT = 'group-hover/card:[clip-path:var(--cut)] group-has-[:focus-visible]/card:[clip-path:var(--cut)] group-has-[:popover-open]/card:[clip-path:var(--cut)] [@media(hover:none)]:[clip-path:var(--cut)]'
const EAR_OPEN = 'hidden group-hover/card:block group-has-[:focus-visible]/card:block group-has-[:popover-open]/card:block [@media(hover:none)]:block'

export type CardItem = Record<string, unknown> & { id: string; createdAt?: string }

type Props = {
  resource: AnyResource
  item: CardItem
  /** What the card is called (a draft: empty) */
  title: string
  /** A folder's first items (its tiles) */
  contents?: Entry[]
  /** An item is over a folder's middle: its dashed square shows (where it would go) */
  dropping?: boolean
  /** A folder: a draft card is being made from it (its dashed tile shows) */
  pending?: boolean
  /** The card's own props: the drag handlers and ref of a real card (none on a draft) */
  box?: ComponentProps<'div'> & { 'data-card-id'?: string; 'data-card-kind'?: string }
  /** The extra classes of the box (a real card's grab cursor, its fade while dragged) */
  className?: string
  /** What sits on the card: the ⋯ menu and the drop bar */
  marks?: ReactNode
  /** Someone else's object (Explore): a folder says nothing about dropping into it */
  readOnly?: boolean
}

/**
 * The look of a Dashboard card, by its resource's `ui.card`: `plain`, a sheet like the take-a-note box's (paperSheet.ts): square, its title and date on top, its preview quoted below
 * behind a thin bar, fading out where it's cut; `image`, a picture on top (a placeholder made from its id: the list has no images), its
 * its title, on the cover of a square pixel-art leather book (book.ts: the picture in a one-pixel outline on it, the title under it, the name on the frame's edge, the pages and a ribbon below); `map`, its preview printed on pixel-art old paper in a thin pixel-art wooden frame filling the card (mapFrame.ts), its title in a narrower box hanging below it, centred on its bottom edge; `folder`,
 * a simple wooden file folder (folderArt.ts), its name on its tab and its first four items as paper tiles in its tray. Only what is inside the box: the real card (ResourceCard) adds drag, menu and zoom, a draft (DraftCard) blurs it.
 * The element of the title carries `data-card-title`, where a draft's title input lands when it is created. What a draft blurs is marked `data-card-body`
 * (the content, never the box with the border), and `data-card-bleed` too when it fills its box to the edge (it is scaled up a little while blurred, so its blurred edge is out of sight).
 */
export default function CardFace({ resource, item, title, contents, dropping, pending, box, className = '', marks, readOnly }: Props) {
  const Icon = resource.ui.icon
  const created = item.createdAt ? new Date(item.createdAt) : null
  const look = resource.ui.card ?? 'plain'
  const date = created && <span className="shrink-0 text-small text-fg-subtle">{DAY_MONTH.format(created)}</span>
  const subtitle = resource.ui.row.subtitle?.(item) || 'Empty'

  if (look === 'map') {
    const mapBox = { position: 'absolute', inset: `${(MAP_INSET / FRAME_SIZE) * 100}%` } as const
    return (
      // The paper and frame in pixel art (mapFrame.ts): a sheet of old paper with a torn edge in a thin wooden frame; the map (smooth) printed on it, its folds, cracks
      // and stains over it; the name hangs on the frame's bottom edge, centred
      <div {...box} className={`group/card relative shrink-0 snap-start ${CARD_SIZE} ${className}`}>
        <PixelRects rects={paperPixels(String(item.id))} width={FRAME_SIZE} height={FRAME_SIZE} />
        <div data-card-body data-card-bleed style={mapBox}>
          {/* Toned toward old sepia, darkened toward its edges: a dark fantasy map, its colours kept */}
          <MapPreview id={String(item.id)} className="size-full [filter:sepia(0.35)_saturate(0.8)_brightness(0.86)_contrast(1.05)]" />
          <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_18px_4px_rgb(25_12_4/0.6)]" />
        </div>
        <PixelRects rects={paperMarks(String(item.id))} width={FRAME_SIZE} height={FRAME_SIZE} />
        <PixelRects rects={FRAME_PIXELS} width={FRAME_SIZE} height={FRAME_SIZE} className="[filter:drop-shadow(0_4px_0_rgb(0_0_0/0.5))_drop-shadow(0_0_8px_rgb(0_0_0/0.35))]" />
        {/* The name on a little wooden plank (WoodSign), centred on the frame's bottom edge (its bottom plank) */}
        <WoodSign title={title} icon={Icon} className="absolute left-1/2 max-w-[85%] -translate-x-1/2 -translate-y-1/2" style={{ top: `${(BOTTOM_PLANK_MIDDLE / FRAME_SIZE) * 100}%` }} />
        {marks}
      </div>
    )
  }

  if (look === 'image') {
    const src = firstImage(item)
    const frame = BOOK_FRAME
    return (
      // A pixel-art book (book.ts): its picture in a one-pixel outline on the cover, its title under it (no plate, no preview or date); its
      // pages and a ribbon along the bottom. On hover it lifts a little off the shelf
      <div {...box} className={`group/card relative shrink-0 snap-start text-start ${BOOK_SIZE} ${className}`} style={{ color: BOOK.ink }}>
        <div className="absolute inset-0 transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-has-[:popover-open]/card:-translate-y-[3px] motion-reduce:transition-none">
          <BookArt className="[filter:drop-shadow(0_4px_0_rgb(0_0_0/0.5))_drop-shadow(0_0_8px_rgb(0_0_0/0.35))]" />
          {/* The picture, filling its box */}
          <div className="overflow-hidden" style={{ ...bookAt(frame.x, frame.y, frame.w, frame.h), backgroundColor: BOOK.picture }}>
            {src ? (
              <img data-card-body data-card-bleed src={src} alt="" className="size-full object-cover [filter:saturate(0.8)_brightness(0.88)_contrast(1.05)]" />
            ) : (
              <div data-card-body data-card-bleed className="flex size-full flex-col items-center justify-center gap-1 text-small" style={{ color: BOOK.pictureInk }}>
                <NoImageIcon aria-hidden className="size-6 opacity-80" />
                No image found
              </div>
            )}
            <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_14px_3px_rgb(0_0_0/0.55)]" />
          </div>
          {/* The title, in the pixel font, on the leather under the picture */}
          <div data-card-title-box className="flex items-center justify-center px-1 text-center" style={bookAt(BOOK_TITLE.x, BOOK_TITLE.y, BOOK_TITLE.w, BOOK_TITLE.h)}>
            <span
              data-card-title
              className="line-clamp-3 font-(family-name:--font-pixel) text-[24px] leading-[25px] font-medium"
              style={{ textShadow: `0 2px 0 ${BOOK.inkShadow}, 0 0 6px rgb(170 40 25 / 0.45)` }}
            >
              {title}
            </span>
          </div>
        </div>
        {marks}
      </div>
    )
  }

  if (look === 'folder') {
    const pct = (v: number) => `${(v / FOLDER_SIZE) * 100}%`
    const t = FOLDER_TRAY
    return (
      // A wooden file folder (folderArt.ts): its name written on its tab, its items as paper tiles in the darker tray of its body
      <div {...box} className={`group/card relative shrink-0 snap-start ${CARD_SIZE} ${className}`}>
        <PixelRects rects={folderPixels(String(item.id))} width={FOLDER_SIZE} height={FOLDER_SIZE} className="[filter:drop-shadow(0_4px_0_rgb(0_0_0/0.5))_drop-shadow(0_0_8px_rgb(0_0_0/0.35))]" />
        <div
          data-card-title-box
          className="absolute flex min-w-0 items-center gap-1.5 px-2"
          style={{ left: pct(1), top: pct(1), width: pct(FOLDER_TAB.w - 2), height: pct(FOLDER_TAB.h - 2), color: FOLDER.ink }}
        >
          <Icon aria-hidden className="size-3.5 shrink-0" />
          <span data-card-title className="min-w-0 truncate font-(family-name:--font-pixel) text-[15px] leading-none font-medium" style={{ textShadow: '0 2.5px 0 #000' }}>
            {title}
          </span>
        </div>
        <div className="absolute flex flex-col gap-2 p-1.5" style={{ left: pct(t.x + 1), top: pct(t.y + 1), width: pct(t.w - 2), height: pct(t.h - 2) }}>
          <FolderFace contents={contents ?? []} dropping={dropping} pending={pending} readOnly={readOnly} />
        </div>
        {marks}
      </div>
    )
  }

  return (
    <div {...box} className={`group/card relative shrink-0 snap-start text-start ${CARD_SIZE} ${className}`}>
      {/* The border follows the sheet's clipped outline, so it is drawn round it by a wrapper */}
      <div className="size-full" style={{ padding: SHEET_IN, filter: pixelOutline(PX, SHEET.border) }}>
        <div className={`size-full ${marks ? CUT : ''}`} style={FOLDS}>
          <div className="relative flex size-full flex-col gap-2 overflow-hidden" style={{ ...SHEET_LOOK, padding: 12 - SHEET_IN }}>
            {/* the dog-ear's back, the corner folded down onto the sheet */}
            <div aria-hidden className="pointer-events-none absolute top-0 right-0" style={{ width: FOLD, height: FOLD, backgroundColor: SHEET.fold, clipPath: dogEar(PX, FOLD) }} />
            {marks && <div aria-hidden className={`pointer-events-none absolute top-0 right-0 ${EAR_OPEN}`} style={{ width: FOLD_OPEN, height: FOLD_OPEN, backgroundColor: SHEET.fold, backgroundImage: 'linear-gradient(rgb(0 0 0 / 0.25) 0 0)', clipPath: dogEar(PX, FOLD_OPEN) }} />}
            <div data-card-body className="flex items-center gap-2 pe-8">
              <ButtonLook data-card-title-box size="sm" icon={Icon} className="min-w-0">
                <span data-card-title className="min-w-0 truncate">
                  {title}
                </span>
              </ButtonLook>
              {date}
            </div>
            <p data-card-body className="line-clamp-4 border-s-2 border-line ps-2 text-body text-fg-muted [mask-image:linear-gradient(to_bottom,black_65%,transparent)]">{subtitle}</p>
          </div>
        </div>
      </div>
      {marks}
    </div>
  )
}
