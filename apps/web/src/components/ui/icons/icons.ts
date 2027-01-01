// Every icon in the app, named for what it is used for. Import icons from here, never from react-icons
// (icons.test.ts checks it). To change an icon everywhere, change the glyph on its line.
import { createElement } from 'react'
import type { IconBaseProps, IconType } from 'react-icons'
import { LuChevronDown, LuChevronLeft, LuChevronRight, LuChevronUp, LuX } from 'react-icons/lu'
export type { IconType } from 'react-icons'

/** The arrows and the ✕, one thick line for all of them, wherever they are (.icon-bold, styles/buttons.css) */
const bold = (icon: IconType): IconType =>
  function BoldIcon({ className = '', ...props }: IconBaseProps) {
    return createElement(icon, { ...props, className: `icon-bold ${className}` })
  }
export const CloseIcon = bold(LuX)
export const ExpandIcon = bold(LuChevronDown)
export const CollapseIcon = bold(LuChevronUp)
export const BackIcon = bold(LuChevronLeft)
export const ForwardIcon = bold(LuChevronRight)

export {
  // General actions
  LuPlus as AddIcon,
  LuMinus as RemoveIcon,
  LuCheck as CheckIcon,
  LuPencil as EditIcon,
  LuTrash2 as DeleteIcon,
  LuSave as SaveIcon,
  LuCopy as CopyIcon,
  LuSearch as SearchIcon,
  LuRefreshCw as RefreshIcon,
  LuRotateCcw as ResetIcon,
  LuRotateCw as RotateIcon,
  LuUndo2 as UndoIcon,
  LuRedo2 as RedoIcon,
  LuDownload as ImportIcon,
  LuSend as SendIcon,
  LuBan as NoneIcon,
  LuEraser as ClearIcon,
  LuArchive as ArchiveIcon,
  LuLoaderCircle as LoadingIcon,
  LuEllipsis as MoreIcon,
  LuInfo as InfoIcon,
  LuTriangleAlert as WarningIcon,
  LuLightbulb as TipIcon,
  // Arrows and movement
  LuChevronsDown as ExpandAllIcon,
  LuChevronsUp as CollapseAllIcon,
  LuChevronsLeftRight as DragSidewaysIcon,
  LuArrowUp as MoveUpIcon,
  LuArrowDown as MoveDownIcon,
  LuArrowUpToLine as ToTopIcon,
  LuArrowDownToLine as ToBottomIcon,
  LuCornerDownRight as ReplyIcon,
  LuCornerUpRight as ForwardLinkIcon,
  LuGripVertical as DragHandleIcon,
  LuGripHorizontal as DragBarIcon,
  // Window and view
  LuMaximize as FullscreenIcon,
  LuMinimize as ExitFullscreenIcon,
  LuMaximize2 as EnlargeIcon,
  LuMinimize2 as ShrinkIcon,
  LuSquareSplitHorizontal as SplitViewIcon,
  LuColumns2 as TwoColumnsIcon,
  LuRows2 as TwoRowsIcon,
  LuColumns3 as ThreeColumnsIcon,
  LuPanelsTopLeft as PanelsIcon,
  LuLayoutDashboard as DashboardIcon,
  LuLayoutTemplate as LayoutIcon,
  LuLayoutList as ListLayoutIcon,
  LuGalleryHorizontal as GalleryIcon,
  LuFrame as FrameIcon,
  LuScan as FitAreaIcon,
  LuFocus as FocusIcon,
  LuLocateFixed as LocateIcon,
  LuSlidersHorizontal as FiltersIcon,
  LuHistory as HistoryIcon,
  LuCompass as ExploreIcon,
  // Things
  LuFolderOpen as FolderOpenIcon,
  LuFolderInput as MoveToFolderIcon,
  LuFileSymlink as ArticleLinkIcon,
  LuFileText as ArticleIcon,
  LuStickyNote as NoteIcon,
  LuMapPin as PointIcon,
  LuMapPinPlus as AddPointIcon,
  LuImage as ImageIcon,
  LuImagePlus as AddImageIcon,
  LuImageOff as NoImageIcon,
  LuCamera as CameraIcon,
  LuLibrary as LibraryIcon,
  LuCalendar as DateIcon,
  LuCalendarRange as DateRangeIcon,
  LuMail as MailIcon,
  LuInbox as InboxIcon,
  LuCreditCard as BillingIcon,
  LuGlobe as PublicIcon,
  LuLock as PrivateIcon,
  LuLockOpen as UnlockedIcon,
  LuLink as LinkIcon,
  LuUnlink as UnlinkIcon,
  LuExternalLink as OpenExternalIcon,
  LuShare2 as ShareIcon,
  LuPin as PinIcon,
  LuPinOff as UnpinIcon,
  LuBookmark as BookmarkIcon,
  LuBookmarkCheck as BookmarkedIcon,
  LuHash as HeadingIcon,
  LuMessageSquareText as MessageIcon,
  LuMessagesSquare as MessagesIcon,
  // People and account
  LuUser as UserIcon,
  LuUserRound as AuthorIcon,
  LuUserPlus as FollowIcon,
  LuUserCheck as FollowingIcon,
  LuUserMinus as UnfollowIcon,
  LuUserSearch as FindPeopleIcon,
  LuUsers as PeopleIcon,
  LuLogOut as SignOutIcon,
  LuFingerprint as PasskeyIcon,
  LuEye as ShowPasswordIcon,
  LuEyeOff as HidePasswordIcon,
  LuShieldCheck as SecurityIcon,
  // Text editing
  LuBold as BoldIcon,
  LuItalic as ItalicIcon,
  LuUnderline as UnderlineIcon,
  LuStrikethrough as StrikethroughIcon,
  LuSubscript as SubscriptIcon,
  LuSuperscript as SuperscriptIcon,
  LuHeading as HeadingMenuIcon,
  LuHeading1 as Heading1Icon,
  LuHeading2 as Heading2Icon,
  LuHeading3 as Heading3Icon,
  LuPilcrow as ParagraphIcon,
  LuList as BulletListIcon,
  LuListOrdered as NumberedListIcon,
  LuListChecks as CheckListIcon,
  LuListTree as ContentsIcon,
  LuQuote as QuoteIcon,
  LuTextQuote as QuoteBlockIcon,
  LuCode as CodeIcon,
  LuCodeXml as CodeBlockIcon,
  LuTable as TableIcon,
  LuHighlighter as HighlightIcon,
  LuPaintbrush as ColourIcon,
  LuOmega as SpecialCharactersIcon,
  LuAlignLeft as AlignLeftIcon,
  LuAlignCenter as AlignCenterIcon,
  LuAlignRight as AlignRightIcon,
  LuAlignJustify as AlignJustifyIcon,
  LuAlignVerticalSpaceBetween as LineSpacingIcon,
  LuMoveHorizontal as LetterSpacingIcon,
  LuSquareDashed as NoBorderIcon,
  LuSquare as BorderIcon,
  // Board tools
  LuType as TextToolIcon,
  LuHexagon as RegionIcon,
  LuSpline as LineIcon,
  LuShapes as ShapesIcon,
  LuWaypoints as AddWaypointsIcon,
  LuMousePointer2 as SelectIcon,
  LuMousePointerClick as ClickIcon,
  LuHand as PanIcon,
  LuLayers as LayersIcon,
  LuGitBranch as BranchIcon,
  LuGitBranchPlus as AddBranchIcon,
  LuSplit as SplitIcon,
  LuFlipHorizontal2 as FlipHorizontalIcon,
  LuFlipVertical2 as FlipVerticalIcon,
} from 'react-icons/lu'

export {
  // Brands
  FaLinkedinIn as LinkedInIcon,
} from 'react-icons/fa'

export {
  // Brands
  SiFacebook as FacebookIcon,
  SiWhatsapp as WhatsAppIcon,
  SiX as XIcon,
} from 'react-icons/si'

export {
  // Brands
  FcGoogle as GoogleIcon,
} from 'react-icons/fc'

// drawn here: a folder (the sidebar's, its path's and cards' object)
export { default as FolderClosedIcon } from './ClaspFolderIcon'
export { default as ProjectIcon } from './ChestIcon'
export { default as LayoutAddIcon } from './LayoutAddIcon'
export { default as NoteAddIcon } from './NoteAddIcon'

// drawn here: a map
export { default as MapIcon } from './CrossMapIcon'

// drawn here, in pixels: the ⋯ beside the Dashboard's project name
export { default as PixelMoreIcon } from './PixelMoreIcon'
