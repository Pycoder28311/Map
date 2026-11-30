import type { KeyboardEvent, ReactNode } from 'react'
import type { ListResult } from '../../lib/crud'
import { formatCell } from '../../lib/crud/format'
import { CrudError } from './CrudError'
import { LoadMore } from './LoadMore'
import { texts } from '../../lib/texts'

export type CrudColumn<T> = {
  /** The row field shown (also the React key of the column) */
  key: string
  label: string
  /** Custom cell; default: the value as text */
  render?: (row: T) => ReactNode
}

type Props<T extends { id: string }> = {
  list: ListResult<T>
  columns: CrudColumn<T>[]
  /** Buttons for one row (edit, delete…), in a last column */
  rowActions?: (row: T) => ReactNode
  /** Makes rows clickable (and reachable with Tab + Enter) */
  onRowClick?: (row: T) => void
  empty?: ReactNode
  caption?: string
}

/** Rows as a table, with loading, error, empty and "Load more" (e.g. admin pages) */
export function CrudTable<T extends { id: string }>({ list, columns, rowActions, onRowClick, empty = texts.common.nothingYet, caption }: Props<T>) {
  if (list.isPending) return <p aria-busy="true">{texts.common.loading}</p>
  if (list.isError && list.rows.length === 0) return <CrudError error={list.error} />
  if (list.rows.length === 0) return <p>{empty}</p>
  const onKey = (row: T) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick?.(row)
  }
  return (
    <>
      <table>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
            {rowActions && <th scope="col">{texts.common.actions}</th>}
          </tr>
        </thead>
        <tbody>
          {list.rows.map((row) => (
            <tr
              key={row.id}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={onRowClick ? onKey(row) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              style={onRowClick ? { cursor: 'pointer' } : undefined}
            >
              {columns.map((c) => (
                <td key={c.key}>{c.render ? c.render(row) : formatCell((row as Record<string, unknown>)[c.key])}</td>
              ))}
              {rowActions && <td onClick={(e) => e.stopPropagation()}>{rowActions(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {list.isError && <CrudError error={list.error} />}
      <LoadMore list={list} />
    </>
  )
}
