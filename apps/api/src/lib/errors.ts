import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

// One error shape for the whole API: { code, message } — the same shape Better Auth uses,
// so the frontend handles every error the same way. Never put internal details in `message`.

export type ErrorBody = { code: string; message: string }

export const errorBody = (code: string, message: string): ErrorBody => ({ code, message })

export class HttpError extends HTTPException {
  constructor(
    status: ContentfulStatusCode,
    public code: string,
    message: string,
  ) {
    super(status, { message })
  }

  override getResponse() {
    return Response.json(errorBody(this.code, this.message), { status: this.status })
  }
}

export const badRequest = (message = 'Invalid request') => new HttpError(400, 'BAD_REQUEST', message)
export const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Please sign in.')
export const forbidden = (message = 'You are not allowed to do this.') => new HttpError(403, 'FORBIDDEN', message)
export const notFound = () => new HttpError(404, 'NOT_FOUND', 'Not found.')
