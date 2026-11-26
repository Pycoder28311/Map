// The registry: ONE crudClient() line per CRUD table (docs/crud-frontend.md). Row types and
// operations come from the API's own types (CrudRows / CrudOperations in apps/api/src/index.ts),
// input types from the shared zod schemas: nothing is written twice. For example:
//
//   import type { CrudOperations, CrudRows } from '@backendformat/api'
//   import type { CreateNote, UpdateNote } from '@backendformat/shared'
//   import { crudClient } from './crud'
//
//   export type Note = CrudRows['notes']
//   export const notes = crudClient<Note, CreateNote, UpdateNote, CrudOperations['notes']>('notes')
//
// An admin table (served at /api/admin/<name>) adds { admin: true }:
//   crudClient<…>('announcements', { admin: true })
import type { CrudOperations, CrudRows } from '@backendformat/api'
import { crudClient } from './crud'

/** An uploaded file of the signed-in user (url, kind, size, name…) */
export type StoredFile = CrudRows['files']

/** The signed-in user's uploads: list them and delete one. Uploading: uploadFile (lib/files.ts) or <FileUpload> */
export const files = crudClient<StoredFile, Record<never, never>, Record<never, never>, CrudOperations['files']>('files')
