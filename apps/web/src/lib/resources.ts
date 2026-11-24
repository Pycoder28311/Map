// The registry: ONE crudClient() line per CRUD table (docs/crud-frontend.md). Row types and
// operations come from the API's own types, input types from the shared zod schemas: nothing is
// written twice.
import type { CrudOperations, CrudRows } from '@backendformat/api'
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
import { crudClient } from './crud'

// ── Demo feature (docs/crud-frontend-plan.md §8) ──────────────────────────────
export type DemoProject = CrudRows['demo-projects']
export type DemoNote = CrudRows['demo-notes']
export type DemoTag = CrudRows['demo-tags']
export type DemoAnnouncement = CrudRows['demo-announcements']

export const demoProjects = crudClient<
  DemoProject,
  CreateDemoProject,
  UpdateDemoProject,
  CrudOperations['demo-projects'],
  Record<never, never>,
  { notes: DemoNote[] }
>('demo-projects', { invalidates: ['demo-notes'] }) // notes?include=project show the project's name

export const demoNotes = crudClient<
  DemoNote,
  CreateDemoNote,
  UpdateDemoNote,
  CrudOperations['demo-notes'],
  { projectId?: string | null; done?: boolean },
  { project: DemoProject | null; tags: DemoTag[] }
>('demo-notes', { invalidates: ['demo-projects'] }) // ?include=notes on a project

export const demoTags = crudClient<DemoTag, CreateDemoTag, UpdateDemoTag, CrudOperations['demo-tags']>('demo-tags', {
  invalidates: ['demo-notes'],
})

export const demoAnnouncements = crudClient<DemoAnnouncement, CreateDemoAnnouncement, UpdateDemoAnnouncement, CrudOperations['demo-announcements']>(
  'demo-announcements',
  { admin: true },
)
