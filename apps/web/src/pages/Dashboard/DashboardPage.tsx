import { SignOutIcon } from '../../components/ui/icons/icons'
import { useNavigate } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import BigCreateButton, { BIG_BUTTON_W } from '../../features/dashboard/BigCreateButton'
import NightBackdrop from '../../features/dashboard/NightBackdrop'
import { STONE_PIXEL } from '../../features/dashboard/stoneButton'
import DashboardSections from '../../features/dashboard/DashboardSections'
import SkyHeader from '../../features/dashboard/SkyHeader'
import TexturePicker from '../../features/dashboard/TexturePicker'
import TypedTitle from '../../features/dashboard/TypedTitle'
import QuickCreate from '../../features/notes/QuickCreate'
import { authClient } from '../../lib/auth-client'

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
 * Recent / Notes / Maps columns are hidden: DashboardColumns), and under that a row of cards per project (its items) and an Orphans row
 */
export default function DashboardPage() {
    const navigate = useNavigate()
    const { data: session } = authClient.useSession()

    const signOut = async () => {
        await authClient.signOut()
        navigate('/auth/sign-in', { replace: true })
    }

    return (
        <div className="relative min-h-full">
            {/* The pixel-art dusk behind it all (dark theme), under a dark overlay */}
            <NightBackdrop dim={0.35} sky={false} />
            {/* The sky picture and its border, with the greeting, the input and the Create buttons on it */}
            <SkyHeader dim={0.35}>
                <div className="mx-auto max-w-[65rem] px-4 pt-40 pb-12">
                    {/* The input and the Create buttons share one narrower width, centred over the sections */}
                    <div className="mx-auto flex w-full max-w-[54rem] flex-col gap-5">
                        {/* The phrase, 160px under the navbar (pt-40), then the page's main input and the Create buttons */}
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
                        <div className="mx-auto flex w-full items-start justify-center gap-3" style={{ maxWidth: TWO_BUTTONS }}>
                            <BigCreateButton lines={['Create', 'article']} art="article" kind="articles" />
                            <BigCreateButton lines={['Create', 'map']} art="map" kind="maps" />
                        </div>
                    </div>
                </div>
            </SkyHeader>
            {/* 48px under the border (pt-12) */}
            <div className="relative mx-auto flex max-w-[65rem] flex-col gap-12 px-4 pt-12 pb-24">
                {/* The background's texture packs, in the gap under the border (it moves nothing) */}
                <TexturePicker className="absolute top-2 right-4" />
                <DashboardSections />

                <footer className="flex items-center justify-between gap-4 border-t border-line pt-4">
                    <p className="text-body text-fg-muted">
                        Signed in as {session?.user.name} ({session?.user.email})
                    </p>
                    <Button tone="gray" icon={SignOutIcon} onClick={signOut}>
                        Sign out
                    </Button>
                </footer>
            </div>
        </div>
    )
}
