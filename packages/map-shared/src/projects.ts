// The projects API (apps/api/src/resources/projects.ts): what a client may send
import { z } from 'zod'
import { DATA } from './data.config'
import { baseVersion, needsOneOf, placeFields, visibilityField } from './objects'

const own = { title: DATA.projects.fields.title.zod, content: DATA.projects.fields.content.zod }

export const projectCreate = z
  .object({ ...own, ...placeFields })
  .partial()
  .strict()
  .refine(...needsOneOf(['title', 'content']))
export const projectUpdate = z
  .object({ ...own, ...placeFields, visibility: visibilityField, baseVersion })
  .partial()
  .strict()
