import { texts } from '../texts'

// How <CrudTable> shows a value when a column has no `render`: always plain text, never HTML

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/** A cell value as plain text: never HTML */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? texts.common.yes : texts.common.no
  if (typeof value === 'string') return ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString() : value
  if (Array.isArray(value)) return value.map(formatCell).join(', ') || '—'
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>
    return formatCell(o.name ?? o.title ?? o.email ?? o.id)
  }
  return String(value)
}
