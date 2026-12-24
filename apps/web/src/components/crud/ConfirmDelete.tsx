import { useState } from 'react'
import type { IconType } from '../ui/icons/icons'
import { useCrudErrorHandler } from '../../lib/crud/errors'
import { CrudError } from './CrudError'
import Button from '../ui/buttons/Button'
import IconButton from '../ui/buttons/IconButton'
import { texts } from '../../lib/texts'

type Props = {
  /** From useRemove() (BackendFormat), or Map's `{ mutateAsync: (id) => actions.remove(id) }` */
  remove: { mutateAsync: (id: string) => Promise<unknown> }
  id: string
  /** What is deleted, shown in the question, e.g. the note's title */
  label: string
  onDone?: () => void
  buttonLabel?: string
  /** Map's look: the first button as an icon (buttonLabel is then its label for screen readers) */
  icon?: IconType
}

/**
 * A Delete button that asks first, in its place (BackendFormat's, in Map's look: docs/plans/53). Explains refusals such as
 * HAS_RELATED_ITEMS; a 401 goes to the sign-in page
 */
export function ConfirmDelete({ remove, id, label, onDone, buttonLabel = texts.common.delete, icon }: Props) {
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
        {icon ? (
          <IconButton icon={icon} label={buttonLabel} className="text-danger" onClick={() => setAsking(true)} />
        ) : (
          <Button variant="underline" className="text-danger" onClick={() => setAsking(true)}>
            {buttonLabel}
          </Button>
        )}
        <CrudError error={error} />
      </>
    )
  }
  return (
    <span role="group" aria-label={texts.common.deleteQuestion(label)} className="flex basis-full flex-wrap items-center justify-end gap-2 text-body">
      <span className="min-w-0 flex-1">{texts.common.deleteQuestion(label)}</span>
      <Button variant="underline" className="text-danger" onClick={confirm} disabled={busy} aria-busy={busy}>
        {busy ? texts.common.deleting : texts.common.confirmDelete}
      </Button>
      <Button variant="underline" onClick={() => setAsking(false)} disabled={busy}>
        {texts.common.cancel}
      </Button>
      <CrudError error={error} />
    </span>
  )
}
