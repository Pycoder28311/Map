import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useDragSurface } from '../../../features/drag/surfaces'
import { useFocusMode } from '../../../features/focus/FocusMode'
import { useLinkPick } from '../../../features/links/linkPick'
import LiftedRow from '../../ui/tree/LiftedRow'
import SidebarChains, { type Band } from './SidebarChains'
import SidebarDropProvider from './SidebarDrop'
import SidebarPixels from './SidebarPixels'
import SidebarTree from './SidebarTree'
import TrashBin from './TrashBin'
import ExploreLink from './ExploreLink'
import { useHoverIntent } from './useHoverIntent'
import { useSidebar } from './useSidebar'

// Hover on the rail: open after resting this long, close this long after leaving (ms)
const PEEK_OPEN_DELAY = 200
const PEEK_CLOSE_DELAY = 150

const FULL = 'var(--sidebar-w)'
const RAIL = 'var(--sidebar-rail)'
// A dragged object over the sidebar looks like one of its rows: as wide as the sidebar's content
// (its width minus the padding on both sides: PX below, twice)
const ROW_W = 'w-[calc(var(--sidebar-w)-var(--sidebar-rail)+2*var(--btn-px)+var(--btn-icon-size)+2*var(--btn-close-p))]'

// Sidebar padding left/right that centers a top-level row in the rail: what's left of the rail
// after a compact row (its icon's box + its padding on both sides), split on both sides
const PX = 'var(--sidebar-pad)'
const ANIMATE = 'duration-(--sidebar-duration) ease-out motion-reduce:transition-none'

/**
 * Side navigation, in three looks (state: useSidebar.ts):
 * - pinned (wide screens, ☰): full width, pushes the page right
 * - rail (wide screens, unpinned): thin, icons only; opens over the page while hovered (peek)
 * - drawer (narrow screens): hidden; ☰ opens it over the page, with a dimmed backdrop
 *
 * Two boxes: the outer one takes space in the row (what pushes the page), the nav lies on it and
 * may be wider (over the page). The tree inside always has the full width and the nav clips it, so
 * opening and closing only reveal/hide the names; no icon ever moves.
 */
export default function Sidebar() {
    const navRef = useRef<HTMLElement>(null)
    // Where the rows are (for the chains, which are fainter along them): the tree and the box that scrolls it
    const treeRef = useRef<HTMLDivElement>(null)
    const scrollRef = useRef<HTMLDivElement>(null)
    const [band, setBand] = useState<Band | null>(null)
    // Over the sidebar, a dragged object (from anywhere) floats as a lifted sidebar row
    useDragSurface('sidebar', navRef, (item) => <LiftedRow label={item.label} icon={item.icon} origin={item.grab} className={ROW_W} />)
    const { isWide, pinned, drawerOpen, closeDrawer, setPeeking } = useSidebar()
    // Linking a map object to notes: kept open, so their link icons can be clicked
    const picking = useLinkPick() !== null
    const peek = useHoverIntent({ enabled: isWide && !pinned, openDelay: PEEK_OPEN_DELAY, closeDelay: PEEK_CLOSE_DELAY })

    useEffect(() => {
        const nav = navRef.current
        const tree = treeRef.current
        const scroll = scrollRef.current
        if (!nav || !tree || !scroll) return
        const measure = () => {
            const base = nav.getBoundingClientRect().top
            const t = tree.getBoundingClientRect()
            const s = scroll.getBoundingClientRect()
            const top = Math.round(Math.max(t.top, s.top) - base)
            const bottom = Math.round(Math.min(t.bottom, s.bottom) - base)
            setBand((old) => (bottom <= top ? null : old && old.top === top && old.bottom === bottom ? old : { top, bottom }))
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(nav)
        observer.observe(tree)
        observer.observe(scroll)
        scroll.addEventListener('scroll', measure, { passive: true })
        return () => {
            observer.disconnect()
            scroll.removeEventListener('scroll', measure)
        }
    }, [])

    // Shared, so what sits next to it (the map editor's tool panel) can move aside while it lies over the page
    const peeking = peek.open || (picking && isWide && !pinned)
    useEffect(() => {
        setPeeking(peeking)
        return () => setPeeking(false)
    }, [peeking, setPeeking])

    // Focus mode (the navbar's Zoom): slid away entirely
    const { on: hidden } = useFocusMode()
    const space = hidden ? '0px' : isWide ? (pinned ? FULL : RAIL) : '0px'
    const open = !hidden && (isWide ? pinned || peek.open || picking : drawerOpen || picking)
    const width = hidden ? '0px' : open ? FULL : isWide ? RAIL : '0px'
    // A dropdown opened from a button in the sidebar (a row's ⋯, the projects') goes when the sidebar closes: in the top layer,
    // it would stay over the page by itself
    useEffect(() => {
        if (!open) navRef.current?.querySelectorAll<HTMLElement>('[popover]').forEach((popover) => popover.hidePopover?.())
    }, [open])
    // Lying over the page (peek or drawer): a shadow separates it
    const floating = open && !(isWide && pinned)

    return (
        // data-popout-edge: bar popouts near it stick to its right edge (ui/overlays/BarPopout)
        // Its width never animates: the page beside it would be laid out and painted again on every frame. It changes once: at once when the
        // sidebar closes, and when it opens only after the nav (which animates, lying over the page) has covered it
        <div
            data-popout-edge="start"
            style={{ width: space }}
            className={`relative z-20 shrink-0 ${space === FULL ? 'transition-[width] duration-0 delay-(--sidebar-duration) motion-reduce:delay-0' : ''}`}
        >
            {!isWide && (
                <div
                    aria-hidden
                    onClick={closeDrawer}
                    className={`fixed inset-0 bg-overlay transition-opacity ${ANIMATE} ${drawerOpen ? '' : 'pointer-events-none opacity-0'}`}
                />
            )}
            <nav
                ref={navRef}
                id="sidebar"
                aria-label="Main"
                inert={hidden || (!open && !isWide)}
                {...peek.handlers}
                style={{ width, '--tree-compact-duration': 'var(--sidebar-duration)' } as CSSProperties}
                className={`ui-chrome ui-sidebar absolute isolate inset-y-0 start-0 overflow-hidden bg-surface [background-image:var(--chrome-texture)] [background-attachment:fixed] transition-[width,box-shadow] ${ANIMATE} ${floating ? 'shadow-xl' : ''}`}
            >
                {/* Chains and pixels behind everything (a theme turns them on); the pixels in front of the chains */}
                <SidebarChains band={band} compact={!open} />
                <SidebarPixels />
                {/* The sections scroll; the trash bin stays at the bottom. Drops on rows and the bin: SidebarDrop */}
                <SidebarDropProvider>
                    <div style={{ paddingInline: PX }} className="flex h-full w-(--sidebar-w) flex-col pt-0 pb-(--sidebar-py)">
                        {/* Never scrolls sideways (e.g. while a dragged object is over it): what sticks out is cut, and
                            a sideways scroll from code (the drag's auto-scroll) is undone at once */}
                        {/* As wide as the sidebar (its padding taken back, then given again inside), so the rows' shadows are not cut */}
                        <div
                            ref={scrollRef}
                            style={{ marginInline: `calc(-1 * ${PX})`, paddingInline: PX }}
                            onScroll={(e) => {
                                if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0
                            }}
                            className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
                        >
                            <div ref={treeRef}>
                                <SidebarTree compact={!open} />
                            </div>
                        </div>
                        {/* Explore, then the Trash, at the bottom (docs/plans/41) */}
                        <div className="mt-(--divider-gap) flex shrink-0 flex-col gap-(--divider-gap) border-t-2 border-line pt-(--divider-gap)">
                            <ExploreLink compact={!open} />
                            <TrashBin compact={!open} />
                        </div>
                    </div>
                </SidebarDropProvider>
            </nav>
        </div>
    )
}
