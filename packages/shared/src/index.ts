// Code used by BOTH apps/web and apps/api: validation schemas, shared types and constants.
// Keep it free of browser-only or Worker-only APIs.
import { z } from 'zod'

/** Max size of one uploaded file (bytes). Checked in the API, can be shown in the UI. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

/** Example schema: create a note. Used by the API validator and the React form. */
export const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  body: z.string().trim().max(5000).default(''),
})

export type CreateNoteInput = z.infer<typeof createNoteSchema>

export type Note = {
  id: string
  userId: string
  title: string
  body: string
  createdAt: string
}
