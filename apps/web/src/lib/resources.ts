// The registry: ONE crudClient() line per CRUD table (docs/crud-frontend.md). Row types come from
// the API's own types and input types from the shared zod schemas: nothing is written twice.
import type { AdminRows, AppType } from '@backendformat/api'
import type {
  CreateDemoAnnouncement,
  CreateDemoNote,
  CreateDemoProject,
  CreateDemoTag,
  UpdateDemoAnnouncement,
  UpdateDemoNote,
  UpdateDemoProject,
  UpdateDemoTag,
} from '@backendformat/shared'
import type { hc, InferResponseType } from 'hono/client'
import { crudClient } from './crud'

type Api = ReturnType<typeof hc<AppType>>['api']
/** A row as GET /api/<name>/:id returns it */
type RowOf<Name extends keyof Api> = Api[Name] extends { ':id': { $get: infer G } }
  ? // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any typed client endpoint
    G extends (...args: any[]) => any
    ? InferResponseType<G, 200>
    : never
  : never

// ── Demo feature (docs/crud-frontend-plan.md §8) ──────────────────────────────
export type DemoProject = RowOf<'demo-projects'>
export type DemoNote = RowOf<'demo-notes'>
export type DemoTag = RowOf<'demo-tags'>
export type DemoAnnouncement = AdminRows['demo-announcements']

export const demoProjects = crudClient<
  DemoProject,
  CreateDemoProject,
  UpdateDemoProject,
  Record<never, never>,
  { notes: DemoNote[] },
  { notes: DemoNote }
>('demo-projects', { invalidates: ['demo-notes'] }) // notes?include=project show the project's name

export const demoNotes = crudClient<
  DemoNote,
  CreateDemoNote,
  UpdateDemoNote,
  { projectId?: string | null; done?: boolean },
  { project: DemoProject | null; tags: DemoTag[] }
>('demo-notes', { invalidates: ['demo-projects'] }) // a project's notes (/:id/notes, ?include=notes)

export const demoTags = crudClient<DemoTag, CreateDemoTag, UpdateDemoTag>('demo-tags', { invalidates: ['demo-notes'] })

export const demoAnnouncements = crudClient<DemoAnnouncement, CreateDemoAnnouncement, UpdateDemoAnnouncement>('demo-announcements', {
  admin: true,
})
