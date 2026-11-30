import type { ListSource } from '../../lib/crud'
import { CrudError } from './CrudError'
import { LoadMore } from './LoadMore'
import { texts } from '../../lib/texts'

type Props<T extends { id: string }> = {
  /** The other table's crudClient, e.g. projects */
  client: ListSource<T>
  value: string | null | undefined
  onChange: (id: string | null) => void
  /** The field shown for each row, e.g. 'name' */
  labelKey: keyof T & string
  /** Filters / sort for the choices (one of the other table's declared lists) */
  query?: Record<string, unknown>
  /** Offer "none" (null) */
  allowNone?: boolean
  noneLabel?: string
  id?: string
  disabled?: boolean
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  onBlur?: () => void
}

/**
 * Pick one row of another table (a belongs-to link such as projectId). Only rows the server lists
 * for this user are offered; the server checks the link again (`linkable`).
 */
export function RelationSelect<T extends { id: string }>({ client, value, onChange, labelKey, query, allowNone = true, noneLabel = '— None —', id, disabled, onBlur, ...aria }: Props<T>) {
  const list = client.useList({ limit: 100, ...query })
  const known = list.rows.some((r) => r.id === value)
  return (
    <>
      <select
        id={id}
        value={value ?? ''}
        disabled={disabled || list.isPending}
        aria-busy={list.isPending}
        aria-invalid={aria['aria-invalid']}
        aria-describedby={aria['aria-describedby']}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      >
        {(allowNone || !value) && <option value="">{allowNone ? noneLabel : '— Choose —'}</option>}
        {value && !known && <option value={value}>{list.isPending ? texts.common.loading : texts.common.current}</option>}
        {list.rows.map((row) => (
          <option key={row.id} value={row.id}>
            {String(row[labelKey] ?? row.id)}
          </option>
        ))}
      </select>
      <CrudError error={list.error} />
      <LoadMore list={list} label={texts.common.showMoreChoices} />
    </>
  )
}
