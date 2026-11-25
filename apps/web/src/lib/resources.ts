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
export {}
