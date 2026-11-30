import type { ListResult } from '../../lib/crud'
import { texts } from '../../lib/texts'

/** "Load more" while the list has another page (keyset pages: never page numbers or totals) */
export function LoadMore({ list, label = texts.common.loadMore }: { list: Pick<ListResult<unknown>, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>; label?: string }) {
  if (!list.hasNextPage) return null
  return (
    <p>
      <button type="button" disabled={list.isFetchingNextPage} aria-busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
        {list.isFetchingNextPage ? texts.common.loading : label}
      </button>
    </p>
  )
}
