import { useEffect, useRef, type ComponentProps } from 'react'
import type { PanelProps } from '../../features/workspace/types'
import Button from '../../components/ui/buttons/Button'
import { getSplit, setSplit } from '../../features/workspace/split'
import { useWorkspace } from '../../features/workspace/useWorkspace'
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
const NOTES = { type: 'notes' }
/** The narrowest the notes' panel opens (px): its title and its New button side by side */
const NOTES_W = 296

// Also a workspace panel (src/panels.ts): no <main> here, AppLayout provides it
/**
 * The main page: the greeting and the quick note input, the two big Create buttons (Create article, Create map) under them (the
 * Recent / Notes / Maps columns are hidden: DashboardColumns), and under that one project at a time (DashboardSections). The notes are
 * not on the page: "See notes", in the note input, opens the Notes page in a panel at the right.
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
    const root = useRef<HTMLDivElement>(null)
    const { isOpen, count, open, close } = useWorkspace()
    const notesOpen = isOpen(NOTES)
    /** Shows the Notes page as a panel: from the Dashboard alone, at its right and as wide as the sidebar (at least NOTES_W), the Dashboard keeping the rest */
    const showNotes = () => {
        if (notesOpen) return
        // (the width the two panes will share: the page's own, while it is the only one)
        const width = count === 1 ? root.current?.offsetWidth : undefined
        open(NOTES)
        const sidebar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-w'))
        if (width && sidebar) setSplit({ ...getSplit(), x: 1 - Math.max(sidebar, NOTES_W) / width })
    }
    return (
        <div ref={root} data-dashboard className="relative min-h-full">
            {/* The pixel-art dusk behind it all (dark theme), under a dark overlay */}
            <NightBackdrop dim={0.35} sky={false} />
            {/* The sky picture and its border, with the greeting, the input and the Create buttons on it */}
            <SkyHeader dim={0.35}>
                <div className="mx-auto max-w-[65rem] px-4 pt-24 pb-[calc(3rem+60px)]">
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
                                <QuickCreate
                                    tall
                                    footer={
                                        <span className="ui-plain-font ui-heading-font flex">
                                            <Button variant="underline" className="ui-quiet ui-roomy" aria-expanded={notesOpen} onClick={notesOpen ? () => close(NOTES) : showNotes}>
                                                {notesOpen ? 'Hide notes' : 'See notes'}
                                            </Button>
                                        </span>
                                    }
                                />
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
            <div className={`relative mx-auto flex w-full max-w-[96rem] flex-col gap-12 px-4 md:px-16 pb-24 pt-12`}>
                <DashboardSections project={project} onNoteAdded={showNotes} />
            </div>
        </div>
    )
}
