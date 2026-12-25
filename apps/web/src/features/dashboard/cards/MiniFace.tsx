import type { ReactNode } from 'react'
import { noteSheet, paperOutline, dogEar, pixelOutline } from '../../../components/ui/pixel/paperSheet'
import type { AnyResource } from '../../../resources/types'
import { PIXEL, units } from '../../../styles/pixelUnit'
import { BOOK } from './book'
import type { CardItem } from './cardFaces'
import { FOLDER } from './folderArt'
import { FRAME, woodPlate } from './mapFrame'
import MapPreview from './MapPreview'
import PixelRects from './PixelRects'

// The cards inside a folder card (FolderFace): small drawings of their own, not the cards scaled down, so their pixels are the app's
// (styles/pixelUnit.ts) like every card's. Less detail: each keeps its shape, its colours and its name.

/** A mini card's height, and the width of the square ones and of a book (px: whole pixels of the drawing) */
export const MINI_H = units(108) * PIXEL
const MINI_W = units(108) * PIXEL
const MINI_BOOK_W = units(87) * PIXEL
export const miniWidth = (look: string) => (look === 'image' ? MINI_BOOK_W : MINI_W)

type Rect = [x: number, y: number, w: number, h: number, fill: string]

const N = MINI_H / PIXEL
const BW = MINI_BOOK_W / PIXEL

/** A book: outline, spine, cover, its two metal corners, the pages' edge and the ribbon */
const BOOK_MINI: Rect[] = [
  [1, 0, BW - 1, N, BOOK.outline],
  [0, 1, 1, N - 2, BOOK.outline],
  [1, 1, 1, N - 2, BOOK.spine],
  [2, 1, BW - 3, N - 2, BOOK.cover],
  [2, 1, BW - 3, 1, BOOK.coverLight],
  [2, 1, 2, N - 2, BOOK.hinge],
  [BW - 5, 1, 4, 1, BOOK.gold],
  [BW - 2, 1, 1, 4, BOOK.gold],
  [BW - 5, N - 6, 4, 1, BOOK.brass],
  [BW - 2, N - 9, 1, 4, BOOK.brass],
  [2, N - 5, BW - 4, 2, BOOK.pages],
  [2, N - 3, BW - 4, 1, BOOK.pagesShade],
  [7, N - 5, 3, 4, BOOK.ribbonLight],
]

/** A map: the backing and paper, and the frame's four planks round them, their ends sticking out a pixel */
const MAP_MINI: Rect[] = (() => {
  const plank = (x: number, y: number, w: number, h: number): Rect[] => [
    [x, y, w, h, FRAME.outline],
    [x + 1, y + 1, w - 2, h - 2, FRAME.wood],
  ]
  return [
    [4, 4, N - 8, N - 8, FRAME.paper],
    ...plank(1, 0, 4, N),
    ...plank(N - 5, 0, 4, N),
    ...plank(0, 1, N, 4),
    ...plank(0, N - 5, N, 4),
  ]
})()

/** A folder: its name's plate, and the dark floor a pixel under it */
const PLATE_H = 8
const FOLDER_MINI: Rect[] = [...woodPlate(N, PLATE_H), [0, PLATE_H + 1, N, N - PLATE_H - 1, FOLDER.tray]]

const SHEET = noteSheet()
const FOLD = 4 * PIXEL
const SHEET_CLIP = paperOutline({ px: PIXEL, fold: FOLD, seed: 11, across: 9, down: 9, wear: 1 })

/** Words on a mini card: the pixel font, small */
const Name = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <span data-card-title className={`font-(family-name:--font-pixel) text-[12px] leading-[13px] font-medium break-words ${className}`}>
    {children}
  </span>
)

export default function MiniFace({ resource, item, title }: { resource: AnyResource; item: CardItem; title: string }) {
  const look = resource.ui.card ?? 'plain'

  if (look === 'image')
    return (
      <div className="relative size-full">
        <PixelRects rects={BOOK_MINI} width={BW} height={N} />
        <div className="absolute inset-x-[12px] top-[12px] bottom-[18px] flex items-center justify-center overflow-hidden text-center" style={{ color: BOOK.ink, textShadow: `0 1px 0 ${BOOK.inkShadow}` }}>
          <Name className="line-clamp-4">{title}</Name>
        </div>
      </div>
    )

  if (look === 'map')
    return (
      <div className="relative size-full">
        <PixelRects rects={MAP_MINI} width={N} height={N} />
        <MapPreview id={String(item.id)} className="absolute inset-[18px] size-[calc(100%-36px)] [filter:sepia(0.35)_saturate(0.8)_brightness(0.86)]" />
        <div className="absolute bottom-0 left-1/2 flex max-w-[84%] -translate-x-1/2 px-1.5 py-[3px]" style={{ backgroundColor: FRAME.woodAlt, color: FOLDER.ink, boxShadow: `0 0 0 ${PIXEL}px ${FRAME.outline}` }}>
          <Name className="min-w-0 truncate">{title}</Name>
        </div>
      </div>
    )

  if (look === 'folder')
    return (
      <div className="relative size-full">
        <PixelRects rects={FOLDER_MINI} width={N} height={N} />
        <div className="absolute inset-x-[6px] top-0 flex h-[24px] items-center justify-center overflow-hidden" style={{ color: FOLDER.ink }}>
          <Name className="min-w-0 truncate">{title}</Name>
        </div>
      </div>
    )

  return (
    <div className="size-full" style={{ padding: 1, filter: pixelOutline(PIXEL, SHEET.border) }}>
      <div className="relative flex size-full flex-col gap-1.5 overflow-hidden p-2" style={{ clipPath: SHEET_CLIP, backgroundColor: SHEET.bg, color: SHEET.fg }}>
        <div aria-hidden className="absolute top-0 right-0" style={{ width: FOLD, height: FOLD, backgroundColor: SHEET.fold, clipPath: dogEar(PIXEL, FOLD) }} />
        <Name className="truncate pe-2">{title}</Name>
        {/* its text, as three lines */}
        {['100%', '80%', '55%'].map((width) => (
          <span key={width} aria-hidden className="h-[3px] shrink-0 opacity-35" style={{ width, backgroundColor: SHEET.fg }} />
        ))}
      </div>
    </div>
  )
}
