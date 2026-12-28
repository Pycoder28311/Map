import type { ReactNode } from 'react'
import { texts } from '../../lib/texts'
import IconButton from '../ui/buttons/IconButton'
import Card from '../ui/Card'
import { BackIcon } from '../ui/icons/icons'

type Props = {
  title: string
  /** Shows the back arrow at the top left */
  onBack?: () => void
  children: ReactNode
}

/** Centered card for the sign-in pages (24rem, not max-w-sm: the theme's --spacing-sm is 4px, styles/tokens.css): the title in the middle, the back arrow left of it */
export default function AuthLayout({ title, onBack, children }: Props) {
  return (
    <main className="grid min-h-dvh place-items-center px-lg py-xl">
      <Card variant="white" className="flex w-full max-w-[24rem] flex-col gap-lg p-6">
        {/* two equal sides, so the title is centred with or without the arrow */}
        <header className="grid grid-cols-[1fr_auto_1fr] items-center">
          {onBack && (
            <IconButton icon={BackIcon} label={texts.common.goBack} onClick={onBack} iconClassName="size-5!" className="ui-hover-plain -ms-base justify-self-start" />
          )}
          <h1 className="col-start-2 text-center text-heading font-semibold">{title}</h1>
        </header>
        {children}
      </Card>
    </main>
  )
}
