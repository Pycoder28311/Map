import type { CSSProperties } from 'react'
import type { ButtonIcon } from '../../../components/ui/icons/IconSlot'
import { PIXEL } from '../../../styles/pixelUnit'
import { FOLDER, FOLDER_TAB } from './folderArt'
import { woodPlate } from './mapFrame'
import PixelRects from './PixelRects'

const PLATE_ART = woodPlate(FOLDER_TAB.w, FOLDER_TAB.h)

/**
 * A folder's or a map's name on its wooden plate (FOLDER_TAB, mapFrame.ts woodPlate): its icon and its name on one row, cut short if it is long. The plate's
 * size; it goes where the card puts it. It carries `data-card-title-box` and its name `data-card-title`, like every card's title. `bare`: the
 * plate is already drawn (a folder's is in its own art)
 */
export default function WoodSign({ title, icon: Icon, bare = false, className = '' }: { title: string; icon: ButtonIcon; bare?: boolean; className?: string }) {
  const size: CSSProperties = { width: FOLDER_TAB.w * PIXEL, height: FOLDER_TAB.h * PIXEL, color: FOLDER.ink }
  return (
    <div data-card-title-box className={`absolute ${className}`} style={size}>
      {!bare && <PixelRects rects={PLATE_ART} width={FOLDER_TAB.w} height={FOLDER_TAB.h} className="overflow-visible" />}
      {/* (its face: inside the outline, and off the shade along its bottom and right) */}
      <div className="absolute flex min-w-0 items-center gap-1 ps-1.5" style={{ inset: `${1.5 * PIXEL}px ${3.5 * PIXEL}px ${3 * PIXEL}px ${1.5 * PIXEL}px` }}>
        <span className="flex shrink-0 [&>svg]:size-6 [&>svg]:[stroke-width:3.25]">
          <Icon aria-hidden />
        </span>
        <span data-card-title className="min-w-0 truncate text-[21px] leading-6 font-bold" style={{ textShadow: '0 2.5px 0 #000' }}>
          {title}
        </span>
      </div>
    </div>
  )
}
