// What clients may send for the demo tables (docs/crud-frontend-plan.md §8). Used by the API
// (apps/api/src/resources/demo.ts) AND the React forms, so both check exactly the same rules.
// Every schema is .strict(): unknown fields are refused by the API (and dropped by the forms).
import { z } from 'zod'
import { safeUrlSchema } from './url'

const linkId = z.string().min(1).max(64)

export const DEMO_TAGS_MAX = 10

export const createDemoProjectSchema = z
  .object({ name: z.string().trim().min(1, 'Enter a name').max(80, 'At most 80 characters') })
  .strict()
export const updateDemoProjectSchema = createDemoProjectSchema.partial()

export const createDemoNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Enter a title').max(120, 'At most 120 characters'),
    body: z.string().trim().max(2000, 'At most 2000 characters').optional(),
    done: z.boolean().optional(),
    projectId: linkId.nullable().optional(),
    tagIds: z.array(linkId).max(DEMO_TAGS_MAX, `At most ${DEMO_TAGS_MAX} tags`).optional(),
    /** A web link (https/http only: safeUrlSchema) */
    url: safeUrlSchema.nullable().optional(),
  })
  .strict()
export const updateDemoNoteSchema = createDemoNoteSchema.partial()

export const createDemoTagSchema = z
  .object({ name: z.string().trim().min(1, 'Enter a name').max(40, 'At most 40 characters') })
  .strict()
export const updateDemoTagSchema = createDemoTagSchema.partial()

export const createDemoAnnouncementSchema = z
  .object({
    title: z.string().trim().min(1, 'Enter a title').max(120, 'At most 120 characters'),
    body: z.string().trim().max(2000, 'At most 2000 characters').optional(),
  })
  .strict()
export const updateDemoAnnouncementSchema = createDemoAnnouncementSchema.partial()

export type CreateDemoProject = z.input<typeof createDemoProjectSchema>
export type UpdateDemoProject = z.input<typeof updateDemoProjectSchema>
export type CreateDemoNote = z.input<typeof createDemoNoteSchema>
export type UpdateDemoNote = z.input<typeof updateDemoNoteSchema>
export type CreateDemoTag = z.input<typeof createDemoTagSchema>
export type UpdateDemoTag = z.input<typeof updateDemoTagSchema>
export type CreateDemoAnnouncement = z.input<typeof createDemoAnnouncementSchema>
export type UpdateDemoAnnouncement = z.input<typeof updateDemoAnnouncementSchema>
