// The folders API (apps/api/src/resources/folders.ts): what a client may send
import { z } from 'zod'
import { DATA } from './data.config'
import { baseVersion, needsOneOf, oneParent, parentFields, placeFields, visibilityField } from './objects'

const own = { title: DATA.folders.fields.title.zod, description: DATA.folders.fields.description.zod }

export const folderCreate = z
  .object({ ...own, ...placeFields, ...parentFields })
  .partial()
  .strict()
  .refine(...needsOneOf(['title']))
  .refine(...oneParent)
export const folderUpdate = z
  .object({ ...own, ...placeFields, ...parentFields, visibility: visibilityField, baseVersion })
  .partial()
  .strict()
  .refine(...oneParent)
