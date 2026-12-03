// Map: the codes are typed (packages/map-shared/src/errors.ts)
import type { ErrorCode, ValidationIssue as ErrorDetail } from '@map/shared'
import { HttpError } from '../errors'

export { badRequest, forbidden, notFound, unauthorized } from '../errors'

export const conflict = (message: string, code: ErrorCode = 'CONFLICT', details?: ErrorDetail[]) => new HttpError(409, code, message, details)
export const validationError = (message: string) => new HttpError(400, 'VALIDATION_ERROR', message)

/**
 * D1 / SQLite constraint errors → clean API errors. Nothing from the database message (table or
 * column names, SQL) reaches the response. Returns null for anything that isn't a constraint error.
 */
export function constraintError(err: unknown, op: 'create' | 'update' | 'remove'): HttpError | null {
  const text = [err, (err as { cause?: unknown })?.cause]
    .map((e) => (e instanceof Error ? e.message : String(e ?? '')))
    .join(' ')
  if (/UNIQUE constraint failed/i.test(text)) return conflict('This already exists.', 'ALREADY_EXISTS')
  if (/FOREIGN KEY constraint failed/i.test(text)) {
    return op === 'remove'
      ? conflict('This has related items. Remove them first.', 'HAS_RELATED_ITEMS')
      : new HttpError(400, 'INVALID_REFERENCE', 'A linked item does not exist.')
  }
  return null
}
