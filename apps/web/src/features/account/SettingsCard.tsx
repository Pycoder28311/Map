import type { ReactNode } from 'react'
import Card from '../../components/ui/Card'

/** One card of the user page: a title, a line under it, then its content */
export default function SettingsCard({ id, title, description, children }: { id?: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card id={id} variant="white" className="flex scroll-mt-6 flex-col gap-5 p-6">
      <div className="flex flex-col gap-1 border-b border-line pb-4">
        <h2 className="text-heading font-semibold">{title}</h2>
        {description && <p className="text-small text-fg-muted">{description}</p>}
      </div>
      {children}
    </Card>
  )
}
