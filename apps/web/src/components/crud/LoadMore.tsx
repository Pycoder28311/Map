import type { ListResult } from '../../lib/crud'

/** "Load more" while the list has another page (keyset pages: never page numbers or totals) */
export function LoadMore({ list, label = 'Load more' }: { list: Pick<ListResult<unknown>, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>; label?: string }) {
  if (!list.hasNextPage) return null
  return (
    <p>
      <button type="button" disabled={list.isFetchingNextPage} aria-busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
        {list.isFetchingNextPage ? 'Loading…' : label}
      </button>
    </p>
  )
}
