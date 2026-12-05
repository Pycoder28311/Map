import { useState } from 'react'
import { useResourceActions } from '../../../lib/resource/hooks'
import type { AnyResource } from '../../../resources/types'
import Button from '../buttons/Button'
import Modal from '../overlays/Modal'
import { CrudError } from '../../crud/CrudError'

type Props = {
  resource: AnyResource
  item: { id: string; title: string }
  onClose: () => void
  /** Called after it was deleted */
  onDeleted?: () => void
  /** Called right before the request, and when it failed (a screen editing the item stops saving it meanwhile) */
  onDeleting?: () => void
  onFailed?: () => void
}

/** "Delete for good?" for any resource: asks first, deletes through the API, says so if it failed */
export default function ResourceDeleteDialog({ resource, item, onClose, onDeleted, onDeleting, onFailed }: Props) {
  const { remove } = useResourceActions(resource)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    onDeleting?.()
    try {
      await remove(item.id)
      onDeleted?.()
      onClose()
    } catch (e) {
      setError(e)
      setBusy(false)
      onFailed?.()
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${resource.ui.label.toLowerCase()}`}
      size="sm"
      footer={
        <>
          <Button tone="gray" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button tone="red" onClick={confirm} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete'}
          </Button>
        </>
      }
    >
      <p className="text-body">Delete "{item.title || resource.ui.untitled}" for good? This can't be undone.</p>
      {/* BackendFormat's message by error code (HAS_RELATED_ITEMS, a lost connection…) */}
      <CrudError error={error} />
    </Modal>
  )
}
