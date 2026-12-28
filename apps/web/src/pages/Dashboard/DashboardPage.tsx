import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import type { PanelProps } from '../../features/workspace/types'
import Button from '../../components/ui/buttons/Button'
import BigCreateButton, { BIG_BUTTON_W } from '../../features/dashboard/BigCreateButton'
import NightBackdrop from '../../features/dashboard/NightBackdrop'
import { STONE_PIXEL } from '../../features/dashboard/stoneButton'
import DashboardSections from '../../features/dashboard/DashboardSections'
import SkyHeader from '../../features/dashboard/SkyHeader'
import TypedTitle from '../../features/dashboard/TypedTitle'
import QuickCreate from '../../features/notes/QuickCreate'

/** The two big Create buttons side by side (px): their width each and the gap between them (gap-3). The note input is a little wider */
const TWO_BUTTONS = 2 * BIG_BUTTON_W * STONE_PIXEL + 12
/** How far past the buttons' outer edges the note input reaches, on each side (px) */
const INPUT_OUTSET = 16
/** How much shorter the note input is at its top (px; QuickCreate's tall box is this much shorter): its top comes down, its bottom stays */
const INPUT_LOWER = 16
/** The shadow and thickness each button's slab shows past its stone on its right (px: three of its pixels): the input is centred on the
 *  stone you see, so it is this much narrower and half of it further left */
const BUTTON_SHADOW = 3 * STONE_PIXEL

// Also a workspace panel (src/panels.ts): no <main> here, AppLayout provides it
/**
 * The main page: the greeting and the quick note input, the two big Create buttons (Create article, Create map) under them (the
 * Recent / Notes / Maps columns are hidden: DashboardColumns), and under that one project at a time (DashboardSections). The notes are
 * out of sight until "See notes", on the banner's border, shows them above the project.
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
    const [showNotes, setShowNotes] = useState(false)
    const root = useRef<HTMLDivElement>(null)
    /** Shows the notes and scrolls them to the middle of the screen; a second press hides them */
    const toggleNotes = () => {
        // (at once, so the section is there to scroll to)
        flushSync(() => setShowNotes(!showNotes))
        if (showNotes) return
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        root.current?.querySelector('[data-dash-block="Notes"]')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' })
    }
    return (
        <div ref={root} data-dashboard className="relative min-h-full">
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
            {/* On the border, its left edge in line with the sections' names (the sections' column and its SPREAD) */}
            <div className="relative z-20 mx-auto h-0 w-full max-w-[96rem] px-4 md:px-16">
                <div className="-mx-3.5 md:-mx-[18px]">
                    {/* (its golden border: styles/gilded.css) */}
                    <span className="gilded absolute -top-1.5 inline-flex -translate-y-1/2">
                        <Button tone="gray" aria-expanded={showNotes} onClick={toggleNotes}>
                            {showNotes ? 'Hide notes' : 'See notes'}
                        </Button>
                    </span>
                </div>
            </div>
            {/* 48px under the border (pt-12). As wide as the page, up to 96rem, with 64px at each side: the room the project's arrows and the
                sections' handles hang in (DashboardSections' HANG) */}
            <div className={`relative mx-auto flex w-full max-w-[96rem] flex-col gap-12 px-4 md:px-16 pb-24 ${showNotes ? 'pt-6' : 'pt-12'}`}>
                <DashboardSections project={project} showNotes={showNotes} onNoteAdded={() => setShowNotes(true)} />
            </div>
        </div>
    )
}
