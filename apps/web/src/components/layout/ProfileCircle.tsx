import { useState, type ComponentType, type ReactNode } from 'react'
import { BillingIcon, ForwardIcon, InboxIcon, SignOutIcon, MessageIcon, ShareIcon, UserIcon, PeopleIcon } from '../ui/icons/icons'
import { useNavigate } from 'react-router-dom'
import { useFollowCounts } from '../../features/follows/followStore'
import { usePendingCount } from '../../features/inbox/inboxStore'
import Avatar from '../../features/people/Avatar'
import SharePanel from '../../features/share/SharePanel'
import { startSharing, stopSharing, useShareState } from '../../features/share/shareStore'
import { authClient } from '../../lib/auth-client'
import IconButton from '../ui/buttons/IconButton'
import BarPopout from '../ui/overlays/BarPopout'
import DropItem from '../ui/overlays/DropItem'

/** A small faint tag at a row's right end: a count, a plan, "Soon" */
function Tag({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <span
      className={`ms-auto inline-flex min-w-5 items-center justify-center px-1.5 text-[0.6875rem] leading-5 font-semibold ${alert ? 'bg-danger text-white' : 'bg-black/25 text-fg-muted'}`}
    >
      {children}
    </span>
  )
}

type Item = { label: string; icon: ComponentType<{ className?: string }>; onClick?: () => void; tag?: ReactNode; disabled?: boolean; title?: string }

/** One row of the menu: icon, label and its tag, the whole width */
function MenuRow({ label, tag, ...item }: Item) {
  return (
    <DropItem {...item}>
      {label}
      {tag}
    </DropItem>
  )
}

/**
 * The menu under the navbar's profile picture: View profile first (the square picture, the name, "View profile ›" under it), a line, then
 * Inbox (with how many invitations wait), Followers, Share, Feedback and the billing plan, a line, and Log out. It grows out of the bar
 * like the navbar's other popouts (BarPopout), stuck to its right end, and its options are the ⋯ menus' (.ui-drop-item, .ui-drop-line)
 */
function ProfileMenu({ user, onClose }: { user: { id: string; name: string; email: string; image?: string | null }; onClose: () => void }) {
  const navigate = useNavigate()
  const pending = usePendingCount()
  const counts = useFollowCounts()
  const [signingOut, setSigningOut] = useState(false)
  const go = (to: string) => {
    onClose()
    navigate(to)
  }

  const items: Item[] = [
    { label: 'Inbox', icon: InboxIcon, onClick: () => go('/inbox'), tag: pending > 0 ? <Tag alert>{pending > 99 ? '99+' : pending}</Tag> : null },
    { label: 'Followers', icon: PeopleIcon, onClick: () => go('/profile#people'), tag: counts ? <Tag>{counts.followers}</Tag> : null },
    {
      label: 'Share',
      icon: ShareIcon,
      onClick: () => {
        onClose()
        startSharing()
      },
    },
    // Not made yet
    { label: 'Feedback', icon: MessageIcon, disabled: true, title: 'Send feedback (soon)', tag: <Tag>Soon</Tag> },
    { label: 'Billing plan', icon: BillingIcon, disabled: true, title: 'Plans and billing (soon)', tag: <Tag>Free</Tag> },
  ]

  const signOut = async () => {
    setSigningOut(true)
    await authClient.signOut()
    onClose()
    navigate('/auth/sign-in', { replace: true })
  }

  return (
    <nav aria-label="Your account" className="ui-drop-list flex min-w-64 flex-col pe-0!">
      <DropItem onClick={() => go('/profile')}>
        <Avatar square person={{ id: user.id, name: user.name, image: user.image ?? null }} size="size-12" />
        <span className="flex min-w-0 flex-col">
          <span className="max-w-48 truncate text-[18px]">{user.name}</span>
          <span className="flex items-center gap-1 text-fg-muted">
            View profile
            <ForwardIcon aria-hidden className="size-4" />
          </span>
        </span>
      </DropItem>
      <div role="separator" className="ui-drop-line" />
      {items.map((item) => (
        <MenuRow key={item.label} {...item} />
      ))}
      <div role="separator" className="ui-drop-line" />
      <MenuRow label={signingOut ? 'Logging out…' : 'Log out'} icon={SignOutIcon} disabled={signingOut} onClick={() => void signOut()} />
    </nav>
  )
}

/** The signed-in user's picture (or a person icon) in the navbar, a square button whose background always shows, with a red dot while invitations wait: a click opens their menu (ProfileMenu) */
export default function ProfileCircle() {
  const { data: session } = authClient.useSession()
  const [open, setOpen] = useState(false)
  const pending = usePendingCount()
  // Sharing (the menu's Share): the popout shows "Choose what to share", then the ways to share; closing it ends share mode
  const sharing = useShareState().phase !== 'idle'
  const user = session?.user
  if (!user) return null
  const shown = open || sharing
  return (
    <BarPopout
      mode="click"
      stick="end"
      flush
      open={shown}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) stopSharing()
      }}
      trigger={
        <span className="relative inline-flex">
          <IconButton label={pending > 0 ? `Your account: ${pending} invitations waiting` : 'Your account'} aria-haspopup="menu" aria-expanded={shown} variant={shown ? 'selected' : 'ghost'} filled bigIcon className="dash-icon">
            {user.image ? <img src={user.image} alt="" className="size-8 object-cover" /> : <UserIcon aria-hidden />}
          </IconButton>
          {/* Invitations waiting (the Inbox is in the menu) */}
          {pending > 0 && <span aria-hidden className="pointer-events-none absolute top-1 right-1 size-2.5 rounded-full bg-danger ring-2 ring-surface" />}
        </span>
      }
    >
      {sharing ? <div className="p-(--popout-p)"><SharePanel /></div> : open && <ProfileMenu user={user} onClose={() => setOpen(false)} />}
    </BarPopout>
  )
}
