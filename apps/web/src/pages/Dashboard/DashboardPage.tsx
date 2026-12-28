import { useEffect, useRef, useState, type ComponentProps } from 'react'
import type { PanelProps } from '../../features/workspace/types'
import IconButton from '../../components/ui/buttons/IconButton'
import { HideNotesIcon, ShowNotesIcon } from '../../components/ui/icons/icons'
import BigCreateButton, { BIG_BUTTON_W } from '../../features/dashboard/BigCreateButton'
import NightBackdrop from '../../features/dashboard/NightBackdrop'
import { STONE_PIXEL } from '../../features/dashboard/stoneButton'
import DashboardSections from '../../features/dashboard/DashboardSections'
import SkyHeader from '../../features/dashboard/SkyHeader'
import TypedTitle from '../../features/dashboard/TypedTitle'
import QuickCreate from '../../features/notes/QuickCreate'
import { useNarrower } from '../../lib/useNarrower'

/** The two big Create buttons side by side (px): their width each and the gap between them (gap-3). The note input is a little wider */
const TWO_BUTTONS = 2 * BIG_BUTTON_W * STONE_PIXEL + 12
/** How far past the buttons' outer edges the note input reaches, on each side (px) */
const INPUT_OUTSET = 16
/** How much shorter the note input is at its top (px; QuickCreate's tall box is this much shorter): its top comes down, its bottom stays */
const INPUT_LOWER = 16
/** The shadow and thickness each button's slab shows past its stone on its right (px: three of its pixels): the input is centred on the
 *  stone you see, so it is this much narrower and half of it further left */
const BUTTON_SHADOW = 3 * STONE_PIXEL

/** The page's narrowest width (px) where the open notes get room beside the sections: less, and they lie over the page */
const NOTES_RAIL_FROM = 1140

// Also a workspace panel (src/panels.ts): no <main> here, AppLayout provides it
/**
 * The main page: the greeting and the quick note input, the two big Create buttons (Create article, Create map) under them (the
 * Recent / Notes / Maps columns are hidden: DashboardColumns), and under that one project at a time (DashboardSections). The notes are
 * out of sight until the arrow at the top right pulls them in: they float at the right of the screen, with no background.
 * `project`: the one to show (its panel, /projects/:id)
 */
export default function DashboardPage({ project }: Partial<PanelProps> & { project?: ComponentProps<typeof DashboardSections>['project'] }) {
    // While the big Create buttons are in view, the floating Create button is faint (styles/buttons.css, data-big-create)
    const big = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!big.current || typeof IntersectionObserver === 'undefined') return
        const root = document.documentElement
        const observer = new IntersectionObserver(([entry]) => root.toggleAttribute('data-big-create', entry.isIntersecting))
        observer.observe(big.current)
        return () => {
            observer.disconnect()
            root.removeAttribute('data-big-create')
        }
    }, [])
    const [page, setPage] = useState<HTMLDivElement | null>(null)
    const narrow = useNarrower(page, NOTES_RAIL_FROM)
    const [rail, setRail] = useState<HTMLElement | null>(null)
    const [notesOpen, setNotesOpen] = useState(false)
    return (
        <div ref={setPage} data-dashboard className="relative min-h-full">
            {/* The arrow and the notes' rail: they stay at the top right while the page scrolls under them */}
            <div className="sticky top-0 z-40 h-0">
                <IconButton
                    icon={notesOpen ? HideNotesIcon : ShowNotesIcon}
                    label={notesOpen ? 'Hide notes' : 'Show notes'}
                    aria-expanded={notesOpen}
                    bigIcon
                    filled
                    className="dash-icon absolute! top-3 right-3"
                    onClick={() => setNotesOpen(!notesOpen)}
                />
                {/* (its box clips it while it is away to the right; as tall as the screen, less the arrow and the floating Create button) */}
                <div className={`absolute top-14 right-2 w-[17rem] overflow-hidden ${notesOpen ? '' : 'pointer-events-none'}`}>
                    <aside
                        ref={setRail}
                        inert={!notesOpen}
                        className={`max-h-[calc(100dvh-13rem)] overflow-y-auto transition-[translate,visibility] duration-300 ease-out motion-reduce:transition-none ${notesOpen ? '' : 'invisible translate-x-full'}`}
                    />
                </div>
            </div>
            {/* The pixel-art dusk behind it all (dark theme), under a dark overlay */}
            <NightBackdrop dim={0.35} sky={false} />
            {/* The sky picture and its border, with the greeting, the input and the Create buttons on it */}
            <SkyHeader dim={0.35}>
                <div className="mx-auto max-w-[65rem] px-4 pt-24 pb-12">
                    {/* The input and the Create buttons share one narrower width, centred over the sections */}
                    <div className="mx-auto flex w-full max-w-[54rem] flex-col gap-5">
                        {/* The phrase, 96px under the navbar (pt-24), then the page's main input and the Create buttons */}
                        <div className="flex flex-col items-center gap-6">
                            {/* centred over the note input under it, which sits this much left of the middle */}
                            <div className="relative" style={{ left: -BUTTON_SHADOW / 2 }}>
                                <TypedTitle text="Build Something Great!" slip="." className="text-center text-6xl font-(family-name:--font-display)" />
                            </div>
                            {/* A little wider than the two Create buttons under it (INPUT_OUTSET past each side) */}
                            <div className="relative w-full" style={{ maxWidth: TWO_BUTTONS + 2 * INPUT_OUTSET - BUTTON_SHADOW, left: -BUTTON_SHADOW / 2, marginTop: INPUT_LOWER }}>
                                <QuickCreate tall />
                            </div>
                        </div>
                        {/* The two big Create buttons, side by side under the input (they open the Create modal on its Article and Map tabs) */}
                        <div ref={big} className="mx-auto flex w-full items-start justify-center gap-3" style={{ maxWidth: TWO_BUTTONS }}>
                            <BigCreateButton lines={['Create', 'article']} art="article" kind="articles" />
                            <BigCreateButton lines={['Create', 'map']} art="map" kind="maps" />
                        </div>
                    </div>
                </div>
            </SkyHeader>
            {/* 48px under the border (pt-12). As wide as the page, up to 96rem, with 64px at each side: the room the project's arrows and the
                sections' handles hang in (DashboardSections' HANG) */}
            <div className={`relative mx-auto flex w-full max-w-[96rem] flex-col gap-12 px-4 md:px-16 pt-12 pb-24 ${notesOpen && !narrow ? 'pr-[18rem]!' : ''}`}>
                <DashboardSections project={project} rail={rail} />
            </div>
        </div>
    )
}
