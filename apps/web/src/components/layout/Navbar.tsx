import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import ZoomButton from '../../features/focus/ZoomButton'
import RecentHistory from '../../features/recent/RecentHistory'
import NavSearch from '../../features/search/NavSearch'
import PopoutLayer from '../ui/overlays/PopoutLayer'
import GlobeLogo from '../ui/icons/GlobeLogo'
import MenuToggleIcon from '../ui/icons/MenuToggleIcon'
import DeskStrip from '../ui/icons/DeskStrip'
import ProfileCircle from './ProfileCircle'
import { useSidebar } from './sidebar/useSidebar'
import IconButton from '../ui/buttons/IconButton'
import { useDeskPage } from './useDeskPage'

// Full class strings so Tailwind can detect them at build time.
// The ☰ button: centred over the sidebar's rail, like the closed sidebar's rows (minus the bar's padding); 46px: its 32px icon
// (size-8 below) plus the square Shade button's padding all round (styles/buttons.css)
const MENU_BUTTON = 'shrink-0 ms-[calc((var(--sidebar-rail)-46px)/2-var(--spacing-base))]'

// The sidebar's colour and grain go on into the bar (fixed, so the two are one piece), and are gone by the start of the Recent button
// (centred, 14rem wide): the bar's own flat colour comes in over them from the left edge to there
const GRAIN =
    '[background-color:var(--chrome,var(--surface))] [background-image:linear-gradient(to_right,transparent,var(--surface)_calc(50%-7rem)),var(--chrome-texture)] [background-attachment:scroll,fixed]'

/**
 * Top bar:
 * - left: ☰ pins/unpins the sidebar (opens/closes it on narrow screens; sidebar/useSidebar.ts) and
 *   turns into an ✕ while it's open; links home
 * - centre: Recent History
 * - right: Search, the profile circle (its menu: profile, Inbox, Followers, Share, …), Zoom (focus mode), over a faint pixel desk of its own
 * Their popouts grow out of the bar's bottom edge in one layer (PopoutLayer), so Search's and Share's
 * join into one shape when both are open.
 */
export default function Navbar() {
    const sidebar = useSidebar()
    // each page has its own faint tools, which slide out when one goes to it; on the Dashboard the globe spins once round with them
    const page = useDeskPage()

    return (
        // As tall as the rail is wide: the ☰ (centred over the rail) is as far from the top as from the left
        // The search and Recent History are as tall as the buttons beside them (Share): --field-h, here, is a normal button's height
        <header style={{ '--field-h': 'var(--btn-md-h)' } as CSSProperties} className={`ui-chrome ui-nav relative flex h-(--sidebar-rail) items-center gap-2 px-base ${GRAIN}`}>
            {/* Its shadow and border, and its popouts' */}
            <PopoutLayer barHeight="var(--sidebar-rail)">
                {/* As big as a sidebar row in the rail, right above them; no background */}
                <IconButton
                    onClick={sidebar.toggle}
                    aria-expanded={sidebar.expanded}
                    aria-controls="sidebar"
                    label={sidebar.expanded ? 'Close menu' : 'Open menu'}
                    bright
                    className={MENU_BUTTON}
                >
                    <MenuToggleIcon open={sidebar.expanded} className="size-8" />
                </IconButton>
                {/* The name, and a faint pixel desk behind it that reaches towards the Recent button (centred, 14rem wide: 8rem from the centre
                    keeps a gap) and fills the bar's height; on narrow screens only the name */}
                <div className="flex h-full min-w-0 items-center gap-2 lg:w-[calc(50%-8rem-var(--sidebar-rail))]">
                    <Link to="/dashboard" className="inline-flex shrink-0 items-center gap-2 text-[32px] leading-none font-(family-name:--font-display)">
                        <GlobeLogo key={page} spin={page === 'dashboard'} className="h-11 w-auto shrink-0" />
                        Cosmos
                    </Link>
                    <DeskStrip key={page} page={page ?? 'dashboard'} className="h-full min-w-0 flex-1 max-lg:hidden" />
                </div>

                {/* Centred in the bar, whatever the sides hold */}
                <div className="absolute inset-y-0 left-1/2 flex -translate-x-1/2">
                    <RecentHistory />
                </div>

                <div className="relative ms-auto flex h-full items-center gap-4">
                    <NavSearch />
                    <ProfileCircle />
                    <ZoomButton />
                </div>
            </PopoutLayer>
        </header>
    )
}
