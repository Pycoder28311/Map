import { RegionIcon, PointIcon, ShapesIcon, LineIcon, TextToolIcon } from '../../components/ui/icons/icons'
import type { PlainIcon } from '../../components/ui/icons/IconSlot'
import type { ObjectKind } from './types'

/** The icon of each kind of object in the lists of objects (layers, nearby) */
export const KIND_ICON: Record<ObjectKind, PlainIcon> = { line: LineIcon, border: RegionIcon, shape: ShapesIcon, text: TextToolIcon, point: PointIcon }
