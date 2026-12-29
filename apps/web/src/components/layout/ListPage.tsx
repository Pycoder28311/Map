import type { ReactNode } from 'react'
import type { PlainIcon } from '../ui/icons/IconSlot'

type Props = {
  title: string
  icon: PlainIcon
  /** The line under the title */
  description?: ReactNode
  /** At the right of the title (a New button) */
  action?: ReactNode
  children: ReactNode
}

// No <main> here: AppLayout provides it
/**
 * A page of cards (Notes, Explore): its header, then its content, 24px between them. As wide as four note cards in a row
 * (4 × 240px + 3 × 16px, and 24px at each side), so both pages start at the same place
 */
export default function ListPage({ title, icon: Icon, description, action, children }: Props) {
  return (
    <div className="mx-auto flex max-w-[66rem] flex-col gap-6 px-4 pt-10 pb-24 sm:px-6">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
            <Icon aria-hidden className="size-7 shrink-0 text-fg-muted" />
            {title}
          </h1>
          {description && <p className="text-body text-fg-muted">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </div>
  )
}
