import Button from '../ui/buttons/Button'
import { texts } from '../../lib/texts'

/** What LoadMore needs of a list: BackendFormat's ListResult, or Map's (lib/resource/hooks.ts) as `toLoadMore` gives it */
export type MoreOfList = { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }

/** Map's lists (`hasMore`, `loadingMore`, `loadMore`) in LoadMore's words */
export const toLoadMore = (list: { hasMore: boolean; loadingMore: boolean; loadMore: () => void }): MoreOfList => ({
  hasNextPage: list.hasMore,
  isFetchingNextPage: list.loadingMore,
  fetchNextPage: list.loadMore,
})

/** "Load more" while the list has another page (keyset pages: never page numbers or totals). Map's look: an underline button */
export function LoadMore({ list, label = texts.common.loadMore, className = '' }: { list: MoreOfList; label?: string; className?: string }) {
  if (!list.hasNextPage) return null
  return (
    <Button
      variant="underline"
      className={className}
      disabled={list.isFetchingNextPage}
      aria-busy={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}
    >
      {list.isFetchingNextPage ? texts.common.loading : label}
    </Button>
  )
}
