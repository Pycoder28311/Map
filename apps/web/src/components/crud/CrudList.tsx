import type { ReactNode } from 'react'
import type { ListResult } from '../../lib/crud'
import { CrudError } from './CrudError'
import { LoadMore } from './LoadMore'
import { texts } from '../../lib/texts'

type Props<T extends { id: string }> = {
  /** From useList / usePagedSource */
  list: ListResult<T>
  renderItem: (row: T) => ReactNode
  /** Shown when there are no rows */
  empty?: ReactNode
  loadMoreLabel?: string
}

/** Rows as a list, with loading, error, empty and "Load more". Row data is rendered as text by React */
export function CrudList<T extends { id: string }>({ list, renderItem, empty = texts.common.nothingYet, loadMoreLabel }: Props<T>) {
  if (list.isPending) return <p aria-busy="true">{texts.common.loading}</p>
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
