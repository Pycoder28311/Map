// The maps API (apps/api/src/resources/maps.ts): what a client may send. The board file and the branch columns are written by the
// file routes only (apps/api/src/routes/map-files.ts)
import { z } from 'zod'
import { DATA } from './data.config'
import { baseVersion, needsOneOf, oneParent, parentFields, placeFields, visibilityField } from './objects'

const own = { title: DATA.maps.fields.title.zod }

export const mapCreate = z
  .object({ ...own, ...placeFields, ...parentFields })
  .partial()
  .strict()
  .refine(...needsOneOf(['title']))
  .refine(...oneParent)
export const mapUpdate = z
  .object({ ...own, ...placeFields, ...parentFields, visibility: visibilityField, baseVersion })
  .partial()
  .strict()
  .refine(...oneParent)

/** POST /api/maps/:id/file/copy: Duplicate's copy of another map's file */
export const mapFileCopy = z.object({ from: z.uuid() }).strict()
/** PUT /api/maps/:id/file?baseVersion=: the file version the save replaces */
export const mapFileSave = z.object({ baseVersion: z.coerce.number().int().min(0) }).strict()
