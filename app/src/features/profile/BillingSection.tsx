import { usageLevel, type Usage, type UsageItem } from '@map/shared'
import { useEffect, useState } from 'react'
import { LuCreditCard } from 'react-icons/lu'
import Button from '../../components/ui/buttons/Button'
import Modal from '../../components/ui/overlays/Modal'
import ProfilePanel from '../../components/ui/ProfilePanel'
import { getUsage } from '../../lib/api/usage'

const PLAN_NAME = { free: 'Free' } as const

/**
 * Billing (docs/plans/42), the whole width: the plan (Free for everyone) and a bar for each thing counted (articles, maps, notes, storage),
 * amber over 80 %, red at the limit. Only shown: nothing is blocked. Edit billing plan says plans are coming
 */
export default function BillingSection({ id }: { id?: string }) {
  const [usage, setUsage] = useState<Usage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [plans, setPlans] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    getUsage(abort.signal).then(setUsage, (e: unknown) => {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load')
    })
    return () => abort.abort()
  }, [attempt])

  return (
    <ProfilePanel id={id} title="Billing" aria-label="Billing" className="scroll-mt-20">
      <div className="flex items-baseline gap-2">
        <h3 className="text-heading font-semibold">{usage ? PLAN_NAME[usage.plan] : 'Free'} plan</h3>
        <span className="text-small text-fg-muted">What you use of it</span>
      </div>
      {error && !usage && (
        <div className="flex items-center gap-3">
          <p role="alert" className="text-body text-danger">
            {error}
          </p>
          <Button
            variant="underline"
            size="sm"
            onClick={() => {
              setError(null)
              setAttempt((a) => a + 1)
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {!usage && !error && <p className="text-body text-fg-subtle">Loading…</p>}
      {usage && (
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {usage.items.map((item) => (
            <UsageBar key={item.key} item={item} />
          ))}
        </dl>
      )}
      <Button icon={LuCreditCard} className="self-center" onClick={() => setPlans(true)}>
        Edit billing plan
      </Button>
      <Modal open={plans} onClose={() => setPlans(false)} title="Plans" size="sm" footer={<Button tone="gray" onClick={() => setPlans(false)}>Close</Button>}>
        <p className="text-body text-fg-muted">Plans are coming soon. Until then every account is on the Free plan.</p>
      </Modal>
    </ProfilePanel>
  )
}

const amount = (item: UsageItem, n: number) => (item.key === 'storageMb' ? `${n} MB` : String(n))

function UsageBar({ item }: { item: UsageItem }) {
  const level = usageLevel(item)
  const share = Math.min(100, item.limit > 0 ? (item.used / item.limit) * 100 : 100)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-body">{item.label}</dt>
        <dd className={`text-small tabular-nums ${level === 'full' ? 'text-danger' : 'text-fg-muted'}`}>
          {item.key === 'storageMb' ? `${item.used} / ${amount(item, item.limit)}` : `${item.used} / ${item.limit}`}
        </dd>
      </div>
      <div
        role="meter"
        aria-label={item.label}
        aria-valuemin={0}
        aria-valuemax={item.limit}
        aria-valuenow={Math.min(item.used, item.limit)}
        aria-valuetext={`${amount(item, item.used)} of ${amount(item, item.limit)}`}
        data-level={level}
        className="ui-usage-bar"
      >
        <span style={{ width: `${share}%` }} />
      </div>
    </div>
  )
}
