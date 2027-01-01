import { InboxIcon, RefreshIcon } from '../../components/ui/icons/icons'
import Button from '../../components/ui/buttons/Button'
import NightBackdrop from '../../features/dashboard/NightBackdrop'
import InboxList from '../../features/inbox/InboxList'
import { useAnswered, usePending } from '../../features/inbox/inboxStore'
import Loading from '../../components/ui/loading/Loading'

// No <main> here: AppLayout provides it
/**
 * The inbox (docs/plans/40): the invitations waiting for me (Accept / Decline), then the ones I answered, newest first, a page at a time.
 * Only invitations to collaborate for now; each kind has its own card (features/inbox/cards)
 */
export default function InboxPage() {
  const pending = usePending()
  const answered = useAnswered()
  return (
    // On the Dashboard's rocks (dark theme), as dark as there
    <div className="relative isolate min-h-full">
      <NightBackdrop sky={false} dim={0.35} />
      <div className="relative mx-auto flex max-w-[44rem] flex-col gap-10 px-4 pt-10 pb-24 sm:px-6">
        <header className="flex items-center gap-3">
          <InboxIcon aria-hidden className="size-7 text-fg-muted" />
          <h1 className="text-3xl font-semibold tracking-tight">Inbox</h1>
          <Button variant="underline" size="sm" icon={RefreshIcon} className="ms-auto" disabled={pending.status === 'loading'} onClick={() => void pending.reload()}>
            Refresh
          </Button>
        </header>

        <section aria-labelledby="inbox-pending" className="flex flex-col gap-3">
          <h2 id="inbox-pending" className="text-heading font-semibold">
            Waiting for you {pending.items.length > 0 && <span className="text-fg-subtle">· {pending.items.length}</span>}
          </h2>
          {pending.status === 'loading' && pending.items.length === 0 && <Loading />}
          {pending.status === 'error' && <p className="text-body text-danger">{pending.error}</p>}
          {pending.status === 'ready' && pending.items.length === 0 && <p className="text-body text-fg-subtle">Nothing is waiting for an answer.</p>}
          <InboxList items={pending.items} label="Invitations waiting for an answer" />
        </section>

        <section aria-labelledby="inbox-answered" className="flex flex-col gap-3">
          <h2 id="inbox-answered" className="text-heading font-semibold">
            Answered
          </h2>
          {answered.status === 'ready' && answered.items.length === 0 && <p className="text-body text-fg-subtle">Nothing answered yet.</p>}
          {answered.status === 'error' && <p className="text-body text-danger">{answered.error}</p>}
          <InboxList items={answered.items} label="Answered invitations" />
          {answered.cursor && (
            <Button variant="underline" size="sm" className="self-start" disabled={answered.status === 'loading'} onClick={() => void answered.more()}>
              Show more
            </Button>
          )}
        </section>
      </div>
    </div>
  )
}
