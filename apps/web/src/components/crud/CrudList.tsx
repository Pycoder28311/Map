import type { ReactNode } from 'react'
import type { ListResult } from '../../lib/crud'
import { CrudError } from './CrudError'
import { LoadMore } from './LoadMore'

type Props<T extends { id: string }> = {
  /** From useList / useChildren / usePagedSource */
  list: ListResult<T>
  renderItem: (row: T) => ReactNode
  /** Shown when there are no rows */
  empty?: ReactNode
  loadMoreLabel?: string
}

/** Rows as a list, with loading, error, empty and "Load more". Row data is rendered as text by React */
export function CrudList<T extends { id: string }>({ list, renderItem, empty = 'Nothing here yet.', loadMoreLabel }: Props<T>) {
  if (list.isPending) return <p aria-busy="true">Loading…</p>
  if (list.isError && list.rows.length === 0) return <CrudError error={list.error} />
  if (list.rows.length === 0) return <p>{empty}</p>
  return (
    <>
      <ul>
        {list.rows.map((row) => (
          <li key={row.id}>{renderItem(row)}</li>
        ))}
      </ul>
      {list.isError && <CrudError error={list.error} />}
      <LoadMore list={list} label={loadMoreLabel} />
    </>
  )
}
