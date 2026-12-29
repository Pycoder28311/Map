import type { ReactNode } from 'react'
import Button from '../../components/ui/buttons/Button'
import HoverLink from '../../components/ui/links/HoverLink'
import { texts } from '../../lib/texts'

// The small parts the sign-in pages share (routes/auth)

/** A form's green button: 24px under what is above it (the form's gap-lg is 16px) */
export const SUBMIT_GAP = 'mt-base'

/** ──── Or ──── between two ways in */
export function OrDivider() {
  return (
    <div className="flex items-center gap-base text-small text-fg-muted">
      <span aria-hidden className="h-px flex-1 bg-line-strong" />
      {texts.signIn.or}
      <span aria-hidden className="h-px flex-1 bg-line-strong" />
    </div>
  )
}

/** A centred line at the foot of a page: a question, then the link that answers it */
export function FootLink({ question, to, children }: { question?: string; to: string; children: ReactNode }) {
  return (
    <p className="text-center text-body text-fg-muted">
      {question && `${question} `}
      <HoverLink to={to} className="text-fg">
        {children}
      </HoverLink>
    </p>
  )
}

/** After an email was sent: "Email didn't arrive?" and the button that sends it again */
export function SendAgain({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between">
      <span className="text-body text-fg-muted">{texts.emailCode.notArrived}</span>
      <Button variant="underline" onClick={onClick} disabled={disabled}>
        {label}
      </Button>
    </div>
  )
}
