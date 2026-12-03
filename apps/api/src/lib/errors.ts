import type { ApiError, ErrorCode, ValidationIssue } from '@map/shared'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

// One error shape for the whole API: { code, message, details? } — the shape Better Auth uses, plus Map's per-field
// `details` (400 VALIDATION_FAILED), so the frontend handles every error the same way. Codes: packages/map-shared/src/errors.ts.
// Never put internal details in `message`.

export type ErrorBody = ApiError

export const errorBody = (code: ErrorCode, message: string, details?: ValidationIssue[]): ErrorBody =>
  details ? { code, message, details } : { code, message }

/** Throw from anywhere (middleware, repos, helpers): Hono and app.onError answer it with errorBody() */
export class HttpError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    public code: ErrorCode,
    message: string,
    public details?: ValidationIssue[],
  ) {
    super(status, { message })
  }

  override getResponse() {
    return Response.json(errorBody(this.code, this.message, this.details), { status: this.status })
  }
}

export const badRequest = (message = 'Invalid request') => new HttpError(400, 'VALIDATION_FAILED', message)
export const unauthorized = (message = 'Please sign in') => new HttpError(401, 'UNAUTHORIZED', message)
export const forbidden = (message = 'You do not have access to this') => new HttpError(403, 'FORBIDDEN', message)
export const notFound = (message = 'Not found.') => new HttpError(404, 'NOT_FOUND', message)

/** Error code for errors that only carry an HTTP status (e.g. Hono's own HTTPException: malformed JSON) */
export function codeForStatus(status: number): ErrorCode {
  if (status === 401) return 'UNAUTHORIZED'
  if (status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 413) return 'PAYLOAD_TOO_LARGE'
  if (status === 415) return 'UNSUPPORTED_MEDIA_TYPE'
  if (status === 429) return 'TOO_MANY_REQUESTS'
  if (status === 503) return 'MAINTENANCE'
  if (status >= 400 && status < 500) return 'VALIDATION_FAILED'
  return 'INTERNAL'
}
