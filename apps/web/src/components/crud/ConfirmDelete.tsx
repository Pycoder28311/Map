import { useState } from 'react'
import { useCrudErrorHandler } from '../../lib/crud'
import { CrudError } from './CrudError'

type Props = {
  /** From useRemove() */
  remove: { mutateAsync: (id: string) => Promise<unknown> }
  id: string
  /** What is deleted, shown in the question, e.g. the note's title */
  label: string
  onDone?: () => void
  buttonLabel?: string
}

/** A Delete button that asks first. Explains refusals such as HAS_RELATED_ITEMS */
export function ConfirmDelete({ remove, id, label, onDone, buttonLabel = 'Delete' }: Props) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const handle = useCrudErrorHandler()

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await remove.mutateAsync(id)
      setAsking(false)
      onDone?.()
    } catch (err) {
      if (!handle(err)) setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!asking) {
    return (
      <>
        <button type="button" onClick={() => setAsking(true)}>
          {buttonLabel}
        </button>
        <CrudError error={error} />
      </>
    )
  }
  return (
    <span role="group" aria-label={`Delete ${label}?`}>
      Delete “{label}”?{' '}
      <button type="button" onClick={confirm} disabled={busy} aria-busy={busy}>
        {busy ? 'Deleting…' : 'Yes, delete'}
      </button>{' '}
      <button type="button" onClick={() => setAsking(false)} disabled={busy}>
        Cancel
      </button>
      <CrudError error={error} />
    </span>
  )
}
