import { useEffect, useState } from 'react'
import { LuLogOut, LuPencil } from 'react-icons/lu'
import { useLocation, useNavigate } from 'react-router-dom'
import Button from '../../components/ui/buttons/Button'
import ErrorText from '../../components/ui/fields/ErrorText'
import AccountSection from '../../features/profile/AccountSection'
import AvatarEditor from '../../features/profile/AvatarEditor'
import BillingSection from '../../features/profile/BillingSection'
import NameForm from '../../features/profile/NameForm'
import ObjectsSection from '../../features/profile/ObjectsSection'
import PeopleSection from '../../features/profile/PeopleSection'
import ProfileBanner from '../../features/profile/ProfileBanner'
import SectionBar, { type BarSection } from '../../features/profile/SectionBar'
import { authClient } from '../../lib/auth-client'
import { DAY_MONTH_YEAR } from '../../lib/dates'

const SECTIONS: BarSection[] = [
  { id: 'objects', label: 'Objects' },
  { id: 'people', label: 'People' },
  { id: 'billing', label: 'Billing' },
  { id: 'account', label: 'Account' },
]

// No <main> here: AppLayout provides it
/**
 * The signed-in user's page (/profile, from the navbar's profile picture; docs/plans/42): a dark fantasy banner with the picture (camera
 * button: change it), the name (Edit name) and the email over its bottom; the section bar on its bottom edge (sticky at the top while
 * scrolling); then the sections, each a lifted panel: the objects (Saved, Liked, Comments, Public, Shared), the people (Followers,
 * Following), billing (the plan and its usage) and the account (change password, change account); Sign out (red) at the bottom.
 */
export default function ProfilePage() {
  const navigate = useNavigate()
  const { data: session } = authClient.useSession()
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [editingName, setEditingName] = useState(false)
  const { hash } = useLocation()
  const user = session?.user
  // /profile#people (the profile menu's Followers): that section is scrolled into view
  useEffect(() => {
    if (!hash || !user) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, user])
  if (!user) return null

  const signOut = async () => {
    setSigningOut(true)
    await authClient.signOut()
    navigate('/sign-in', { replace: true })
  }

  return (
    <div className="relative min-h-full pb-24">
      {/* The banner, the whole width of the page, fading into it at the bottom; the picture and the name over its lower part */}
      <div className="relative h-60 sm:h-72 lg:h-80">
        <div className="absolute inset-0 overflow-hidden">
          <ProfileBanner />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-b from-transparent to-surface-muted" />
        </div>
        <header className="absolute inset-x-0 bottom-10 mx-auto flex max-w-[56rem] items-end gap-4 px-4 sm:gap-6 sm:px-6">
          <AvatarEditor name={user.name} image={user.image} onError={setAvatarError} />
          <div className="flex min-w-0 flex-col gap-1 pb-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{user.name}</h1>
              <Button variant="underline" size="xs" icon={LuPencil} aria-expanded={editingName} className="shrink-0" onClick={() => setEditingName(!editingName)}>
                Edit name
              </Button>
            </div>
            <p className="truncate text-body text-fg-muted">
              {user.email}
              {user.createdAt && <span className="text-fg-subtle"> · Joined {DAY_MONTH_YEAR.format(new Date(user.createdAt))}</span>}
            </p>
          </div>
        </header>
      </div>

      <SectionBar sections={SECTIONS} />

      <div className="relative mx-auto flex max-w-[56rem] flex-col gap-14 px-4 pt-10 sm:px-6">
        {(editingName || avatarError) && (
          <div className="-mt-4 flex max-w-[28rem] flex-col gap-3">
            <ErrorText>{avatarError}</ErrorText>
            {editingName && <NameForm name={user.name} />}
          </div>
        )}

        <ObjectsSection id="objects" />
        <PeopleSection id="people" />
        <BillingSection id="billing" />
        <AccountSection id="account" email={user.email} />

        {/* Sign out, in red, at the end of the page */}
        <footer className="flex items-center justify-between gap-4 border-t border-line pt-6">
          <p className="text-body text-fg-muted">Signed in as {user.email}</p>
          <Button tone="red" icon={LuLogOut} onClick={signOut} disabled={signingOut}>
            {signingOut ? 'Signing out...' : 'Sign out'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
