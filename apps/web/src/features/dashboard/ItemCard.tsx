import { useState } from 'react'
import Modal from '../../components/ui/overlays/Modal'
import { useResourceMenu } from '../../lib/resource/actions'
import ShareOptions from '../share/ShareOptions'
import type { AnyResource } from '../../resources/types'
import type { Entry } from '../../lib/resource/reorder'
import type { PlaceTarget } from '../drag/placeDrop'
import ResourceCard from './ResourceCard'

type Item = Record<string, unknown> & { id: string; createdAt?: string }

/** One item of any resource as a card in a Dashboard row, with its own ⋯ menu (pin, move to…, trash, delete) */
/** `place`: its place in the row, for drops before or after it (none: it takes no drops) */
export default function ItemCard({ resource, item, onOpen, place, contents, onDraftIn, pending, scope, closed }: { closed?: boolean; scope?: string; resource: AnyResource; item: Item; onOpen: () => void; place?: PlaceTarget; contents?: Entry[]; onDraftIn?: (kind: AnyResource) => void; pending?: boolean }) {
  const { menuOf, dialogs } = useResourceMenu(resource)
  // A tick later: the menu hands focus back to its ⋯ as it closes, which would take it from the draft's name
  const onDraft = onDraftIn && ((kind: AnyResource) => void window.setTimeout(() => onDraftIn(kind), 60))
  const [sharing, setSharing] = useState(false)
  // A book's menu has Edit (it opens the item) and Share too
  const book = resource.ui.card === 'image' ? { onEdit: onOpen, onShare: () => setSharing(true) } : undefined
  return (
    <>
      <ResourceCard
        resource={resource}
        scope={scope}
        closed={closed}
        item={item}
        onOpen={onOpen}
        place={place}
        contents={contents}
        pending={pending}
        menu={menuOf({ id: item.id, title: resource.ui.row.title(item), pinned: resource.ui.row.pinned?.(item) }, { onDraft, book })}
      />
      {dialogs}
      {sharing && (
        <Modal open onClose={() => setSharing(false)} title="Share" size="sm">
          {item.visibility !== 'public' && <p className="p-1 pb-2 text-small text-fg-muted">It is private: only you can open this link. Make it public from the ⋯ on its page.</p>}
          <ShareOptions id={`${resource.panelType}:${item.id}`} />
        </Modal>
      )}
    </>
  )
}
