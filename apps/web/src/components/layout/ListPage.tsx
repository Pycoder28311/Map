import type { ReactNode } from 'react'
import NightBackdrop from '../../features/dashboard/NightBackdrop'
import Button from '../ui/buttons/Button'
import { BackIcon } from '../ui/icons/icons'
import type { PlainIcon } from '../ui/icons/IconSlot'

type Props = {
  title: string
  icon: PlainIcon
  /** The line under the title */
  description?: ReactNode
  /** At the right of the title (a New button); where the page is narrow (a phone, a narrow panel), centred under the content */
  action?: ReactNode
  /** Shows "← Back" in a row above the title */
  onBack?: () => void
  backLabel?: string
  /** No rocks behind it (the notes) */
  plain?: boolean
  children: ReactNode
}

// No <main> here: AppLayout provides it
/**
 * A page of cards (Notes, Explore): its header, then its content, 24px between them. As wide as four note cards in a row
 * (4 × 240px + 3 × 16px, and 24px at each side), so both pages start at the same place.
 * On the Dashboard's rocks (dark theme), as dark as there, unless it is `plain`
 */
export default function ListPage({ title, icon: Icon, description, action, onBack, backLabel, plain = false, children }: Props) {
  return (
    // (@container: what narrows goes by the page's own width, in a panel too)
    <div className="@container relative isolate min-h-full">
      {!plain && <NightBackdrop sky={false} dim={0.35} />}
      <div className="relative mx-auto flex max-w-[66rem] flex-col gap-6 px-4 pt-10 pb-24 sm:px-6 in-data-pane:pt-18 @max-[20rem]:px-2">
        {onBack && (
          <Button variant="underline" icon={BackIcon} onClick={onBack} className="-mb-2 self-start">
            {backLabel}
          </Button>
        )}
        {/* The button is in the title's row, at its right; the description under both */}
        <header className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-4">
            <h1 className="flex min-w-0 items-center gap-3 text-3xl font-semibold tracking-tight">
              <Icon aria-hidden className="size-7 shrink-0 text-fg-muted" />
              {title}
            </h1>
            {/* (where the page is narrow, it is under the cards instead) */}
            {action && <div className="shrink-0 @max-[40rem]:hidden">{action}</div>}
          </div>
          {description && <p className="text-body text-fg-muted">{description}</p>}
        </header>
        {children}
        {action && <div className="flex justify-center @[40rem]:hidden">{action}</div>}
      </div>
    </div>
  )
}
