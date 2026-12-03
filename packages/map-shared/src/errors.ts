/** Every error the API can answer with. The shape matches Better Auth's own errors. */
export const ERROR_CODES = [
  // generic
  'UNAUTHORIZED',
  'FORBIDDEN',
  'FORBIDDEN_ORIGIN',
  'NOT_FOUND',
  'CONFLICT', // the row was saved by someone else since the version this write changes (409)
  'VALIDATION_FAILED',
  'TOO_MANY_REQUESTS',
  'SERVER_MISCONFIGURED',
  'INTERNAL',
  // the API core (docs/plans/45, BackendFormat's middleware)
  'BAD_REQUEST', // a sign-in or password action whose JSON can't be read (400)
  'PAYLOAD_TOO_LARGE', // a sign-in or password action's body over 10 KB (413)
  'UNSUPPORTED_MEDIA_TYPE', // a sign-in or password action not sent as JSON (415)
  'MAINTENANCE', // the site is read-only for a moment (MAINTENANCE = "read-only", 503)
  // auth (docs/plans/46, BackendFormat's admin gate)
  'ADMIN_REAUTH_REQUIRED', // an admin without a passkey sign-in in the last 12 hours (403)
  // uploads
  'NO_FILES',
  'TOO_MANY_FILES',
  'FILE_TOO_LARGE',
  'UNSUPPORTED_FILE_TYPE',
  // the CRUD system (docs/plans/49, BackendFormat's lib/crud)
  'VALIDATION_ERROR', // a body or a list's query the table doesn't take (400)
  'INVALID_REFERENCE', // a sent id (projectId, attachedMapId, …) points to nothing the caller may link to (400)
  'ALREADY_EXISTS', // a unique value taken (409)
  'HAS_RELATED_ITEMS', // a delete refused by a foreign key (409)
  // resources
  'UNKNOWN_IMAGE',
  'UNKNOWN_REFERENCE', // a sent id (postId, plantId, …) points to nothing
  // follows and invitations (docs/plans/40)
  'NOT_FOLLOWING', // an invitation to someone the sender does not follow (403)
  'ALREADY_INVITED', // an invitation of this kind for this person is still pending (409)
  'ALREADY_COLLABORATOR', // the person is on the item already: change their role instead (409)
  'NOT_AVAILABLE', // the item an invitation is about is in its owner's Trash or gone (410)
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

export type ValidationIssue = { path: string; message: string }

/** The JSON body of every error response */
export type ApiError = {
  code: ErrorCode
  message: string
  details?: ValidationIssue[]
}
