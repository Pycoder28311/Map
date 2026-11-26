import type { ListSource } from '../../lib/crud'
import { CrudError } from './CrudError'
import { LoadMore } from './LoadMore'
import { texts } from '../../lib/texts'

type Props<T extends { id: string }> = {
  /** The other table's crudClient, e.g. tags */
  client: ListSource<T>
  value: readonly string[] | undefined
  onChange: (ids: string[]) => void
  labelKey: keyof T & string
  /** At most this many (from the schema) */
  max?: number
  query?: Record<string, unknown>
  /** Prefix for the checkbox ids (the first one gets exactly this id, for focus) */
  id?: string
  disabled?: boolean
  'aria-describedby'?: string
  onBlur?: () => void
}

/**
 * Pick several rows of another table (a many-to-many link such as tagIds) as checkboxes. No
 * duplicates; at most `max`. The server checks every link again.
 */
export function MultiRelationSelect<T extends { id: string }>({ client, value = [], onChange, labelKey, max, query, id = 'multi', disabled, onBlur, ...aria }: Props<T>) {
  const list = client.useList({ limit: 100, ...query })
  const selected = new Set(value)
  const full = max !== undefined && selected.size >= max
  const toggle = (rowId: string, on: boolean) => {
    const next = new Set(selected)
    if (on) next.add(rowId)
    else next.delete(rowId)
    onChange([...next])
  }
  if (list.isPending) return <p aria-busy="true">{texts.common.loading}</p>
  return (
    <div aria-describedby={aria['aria-describedby']} onBlur={onBlur}>
      {list.rows.length === 0 && <p>{texts.common.nothingToChoose}</p>}
      {list.rows.map((row, i) => {
        const checked = selected.has(row.id)
        return (
          <label key={row.id} style={{ display: 'block' }}>
            <input
              id={i === 0 ? id : `${id}-${i}`}
              type="checkbox"
              checked={checked}
              disabled={disabled || (!checked && full)}
              onChange={(e) => toggle(row.id, e.target.checked)}
            />{' '}
            {String(row[labelKey] ?? row.id)}
          </label>
        )
      })}
      {max !== undefined && (
        <p>
          {selected.size} of {max} selected
        </p>
      )}
      <CrudError error={list.error} />
      <LoadMore list={list} label={texts.common.showMoreChoices} />
    </div>
  )
}
