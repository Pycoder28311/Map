import { darker } from '../../../components/ui/fields/colour'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { NoImageIcon } from '../../../components/ui/icons/icons'
import { dogEar, foldCut, foldEar, noteSheet, PAPER_STAINS, paperOutline, pixelOutline, sheetInk, type NoteSheet } from '../../../components/ui/pixel/paperSheet'
import type { AnyResource } from '../../../resources/types'
import type { Entry } from '../../../lib/resource/reorder'
import { PIXEL, units } from '../../../styles/pixelUnit'
import { NOTE_FOLD } from './CardMenu'
import { CARD_SIZE } from './cardStyles'
import { BOOK, BOOK_FRAME, BOOK_SIZE, BOOK_TITLE, bookAt } from './book'
import BookArt from './BookArt'
import PixelRects from './PixelRects'
import { useEditors } from './useEditors'
import { FRAME, FRAME_H, FRAME_PIXELS, FRAME_W, MAP_INSET, paperMarks, paperPixels } from './mapFrame'
import { FOLDER_H, FOLDER_TRAY, FOLDER_W, folderPixels } from './folderArt'
import FolderFace from './FolderFace'
import MapPreview from './MapPreview'
import WoodSign from './WoodSign'
import { DAY_MONTH, DAY_MONTH_YEAR } from '../../../lib/dates'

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
const lookOf = (sheet: NoteSheet) =>
  ({
    clipPath: paperOutline({ px: PX, fold: FOLD, seed: 11, across: 25, down: 25 }),
    backgroundColor: sheet.bg,
    backgroundImage: PAPER_STAINS,
    boxShadow: sheet.edge,
    color: sheet.fg,
    ...sheetInk(sheet),
  }) as CSSProperties
const SHEET = noteSheet()
const SHEET_LOOK = lookOf(SHEET)
/** A note's card is on the old paper round a map (mapFrame.ts), a little darker; it is short, its title and three lines at most */
const NOTE_SHEET = noteSheet(darker(FRAME.paper, 0.1))
const NOTE_LOOK = lookOf(NOTE_SHEET)
const NOTE_SIZE = 'h-[122px] w-[240px]'

/** With a ⋯ (CardMenu), the sheet's corner is a fold that moves (paperSheet.ts foldCut), a pixel at a time: pointed at, it folds down further, under the ⋯ */
const FOLD_OPEN = NOTE_FOLD * PX
const FOLDS = { '--rest': `${FOLD}px`, '--open': `${FOLD_OPEN}px` } as CSSProperties
const FOLDING =
  '[--fold:var(--rest)] [transition:--fold_160ms_steps(7)] motion-reduce:transition-none ' +
  'group-hover/card:[--fold:var(--open)] group-data-holds-focus/card:[--fold:var(--open)] group-data-holds-popover/card:[--fold:var(--open)] [@media(hover:none)]:[--fold:var(--open)]'
const FOLD_CUT = foldCut(PX, FOLD_OPEN)
const FOLD_EAR = foldEar(PX, FOLD_OPEN)

/** A book's, a map's or a folder's date (when it was last changed), on a faint ground so it reads over what is under it */
function CardDate({ date, className }: { date: Date; className: string }) {
  return (
    <time dateTime={date.toISOString()} title={`Last updated ${date.toLocaleString()}`} className={`pointer-events-none absolute bg-black/45 px-1.5 py-1 text-[12px] leading-none text-white/85 [clip-path:var(--pixel-corners)] ${className}`}>
      {DAY_MONTH_YEAR.format(date)}
    </time>
  )
}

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
  /** What was let go into a folder and is still falling in (its panel type) */
  landing?: string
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
 * a simple wooden file folder (folderArt.ts), its name on a wooden plate and its first four items, as small cards (MiniFace), on its body (FolderFace). Only what is inside the box: the real card (ResourceCard) adds drag, menu and zoom, a draft (DraftCard) blurs it.
 * The element of the title carries `data-card-title`, where a draft's title input lands when it is created. What a draft blurs is marked `data-card-body`
 * (the content, never the box with the border), and `data-card-bleed` too when it fills its box to the edge (it is scaled up a little while blurred, so its blurred edge is out of sight).
 */
export default function CardFace({ resource, item, title, contents, dropping, landing, pending, box, className = '', marks, readOnly }: Props) {
  const Icon = resource.ui.icon
  const created = item.createdAt ? new Date(item.createdAt) : null
  const look = resource.ui.card ?? 'plain'
  const editors = useEditors(look === 'image' ? String(item.id) : null)
  const updated = item.updatedAt ? new Date(String(item.updatedAt)) : null
  const date = created && <span className="shrink-0 text-small text-fg-subtle">{DAY_MONTH.format(created)}</span>
  const subtitle = resource.ui.row.subtitle?.(item) || 'Empty'

  if (look === 'map') {
    const mapBox = { position: 'absolute', inset: `${(MAP_INSET / FRAME_H) * 100}% ${(MAP_INSET / FRAME_W) * 100}%` } as const
    return (
      // The paper and frame in pixel art (mapFrame.ts): a sheet of old paper with a torn edge in a thin wooden frame; the map (smooth) printed on it, its folds, cracks
      // and stains over it; the name hangs on the frame's bottom edge, centred
      <div {...box} className={`group/card relative shrink-0 snap-start ${CARD_SIZE} ${className}`}>
        <PixelRects rects={paperPixels(String(item.id))} width={FRAME_W} height={FRAME_H} />
        <div data-card-body data-card-bleed style={mapBox}>
          {/* Toned toward old sepia, darkened toward its edges: a dark fantasy map, its colours kept */}
          <MapPreview id={String(item.id)} className="size-full [filter:sepia(0.35)_saturate(0.8)_brightness(0.86)_contrast(1.05)]" />
          <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_18px_4px_rgb(25_12_4/0.6)]" />
        </div>
        <PixelRects rects={paperMarks(String(item.id))} width={FRAME_W} height={FRAME_H} />
        <PixelRects rects={FRAME_PIXELS} width={FRAME_W} height={FRAME_H} className="[filter:drop-shadow(0_4px_0_rgb(0_0_0/0.5))_drop-shadow(0_0_8px_rgb(0_0_0/0.35))]" />
        {/* The name on a folder's wooden plate (WoodSign), centred on the frame's bottom plank */}
        <WoodSign title={title} icon={Icon} className="-bottom-1 left-1/2 -translate-x-1/2" />
        {/* When it was last changed, at the map's bottom right, above its name's plate */}
        {updated && <CardDate date={updated} className="right-6 bottom-9" />}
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
        <div className="absolute inset-0 transition-transform duration-200 ease-out group-hover/card:-translate-y-[3px] group-data-holds-popover/card:-translate-y-[3px] motion-reduce:transition-none">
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
          <div data-card-title-box className="flex flex-col items-center justify-start px-1 pt-1 text-center" style={bookAt(BOOK_TITLE.x, BOOK_TITLE.y, BOOK_TITLE.w, BOOK_TITLE.h)}>
            <span
              data-card-title
              className={`${editors ? 'line-clamp-2' : 'line-clamp-3'} text-[21px] leading-[25px] font-bold`}
              style={{ textShadow: `0 2px 0 ${BOOK.inkShadow}, 0 0 6px rgb(170 40 25 / 0.45)` }}
            >
              {title}
            </span>
            {editors && (
              <span className="flex max-w-full gap-1 text-small opacity-75">
                <span className="truncate">{editors.first}</span>
                <span className="shrink-0">+{editors.others}</span>
              </span>
            )}
          </div>
          {/* When it was last changed, in the cover's bottom right */}
          {updated && (
            <div className="pointer-events-none" style={bookAt(BOOK_TITLE.x, BOOK_TITLE.y, BOOK_TITLE.w, BOOK_TITLE.h)}>
              <CardDate date={updated} className="right-0 bottom-0" />
            </div>
          )}
        </div>
        {marks}
      </div>
    )
  }

  if (look === 'folder') {
    const pctX = (v: number) => `${(v / FOLDER_W) * 100}%`
    const pctY = (v: number) => `${(v / FOLDER_H) * 100}%`
    const t = FOLDER_TRAY
    return (
      // A wooden file folder (folderArt.ts): its name written on its plate, its items' own cards, small, on its body
      <div {...box} className={`group/card relative shrink-0 snap-start ${CARD_SIZE} ${className}`}>
        <PixelRects rects={folderPixels(String(item.id))} width={FOLDER_W} height={FOLDER_H} className="[filter:drop-shadow(0_4px_0_rgb(0_0_0/0.5))_drop-shadow(0_0_8px_rgb(0_0_0/0.35))]" />
        <WoodSign bare title={title} icon={Icon} className="top-0 left-0" />
        <div className="absolute flex flex-col p-[3px]" style={{ left: pctX(t.x + 1.5), top: pctY(t.y + 1), width: pctX(t.w - 3), height: pctY(t.h - 2.5) }}>
          <FolderFace contents={contents ?? []} dropping={dropping} landing={landing} pending={pending} readOnly={readOnly} />
        </div>
        {/* When it was last changed, at the folder's bottom right */}
        {updated && <CardDate date={updated} className="right-2 bottom-2" />}
        {marks}
      </div>
    )
  }

  // (a note is what opens in the centred modal)
  const note = Boolean(resource.surfaces.modal)
  const sheet = note ? NOTE_SHEET : SHEET
  return (
    <div {...box} className={`group/card relative shrink-0 snap-start text-start ${note ? NOTE_SIZE : CARD_SIZE} ${className}`}>
      {/* The border follows the sheet's clipped outline, so it is drawn round it by a wrapper */}
      <div className="size-full" style={{ padding: SHEET_IN, filter: pixelOutline(PX, sheet.border) }}>
        <div className={`size-full ${marks ? FOLDING : ''}`} style={{ ...FOLDS, clipPath: marks ? FOLD_CUT : undefined }}>
          <div className="relative flex size-full flex-col gap-2 overflow-hidden" style={{ ...(note ? NOTE_LOOK : SHEET_LOOK), padding: 12 - SHEET_IN }}>
            {/* the dog-ear's back, the corner folded down onto the sheet (with a ⋯, it moves) */}
            {marks ? (
              <div aria-hidden className="pointer-events-none absolute top-0 right-0 z-1 size-(--fold)" style={{ backgroundColor: sheet.fold, clipPath: FOLD_EAR }} />
            ) : (
              <div aria-hidden className="pointer-events-none absolute top-0 right-0" style={{ width: FOLD, height: FOLD, backgroundColor: sheet.fold, clipPath: dogEar(PX, FOLD) }} />
            )}
            <div data-card-body className="flex items-center gap-2 pe-8">
              <div data-card-title-box className="min-h-6 min-w-0 text-[21px] leading-6 font-bold">
                <span data-card-title className="block truncate">
                  {title}
                </span>
              </div>
              {date}
            </div>
            <p data-card-body className={`${note ? 'line-clamp-3 shrink-0' : 'line-clamp-6 [mask-image:linear-gradient(to_bottom,black_65%,transparent)]'} border-s-2 border-line ps-2 text-body text-fg-muted`}>{subtitle}</p>
          </div>
        </div>
      </div>
      {marks}
    </div>
  )
}
