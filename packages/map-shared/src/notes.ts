// The notes API (apps/api/src/resources/notes.ts): what a client may send
import { z } from 'zod'
import { DATA } from './data.config'
import { baseVersion, needsOneOf, oneParent, parentFields, placeFields, rowId, visibilityField, type FieldsRule } from './objects'

const own = { title: DATA.notes.fields.title.zod, content: DATA.notes.fields.content.zod }

/**
 * What the note is about (docs/plans/38): one map (or a node of it: `attachedNode`) or one article, at most. The three are sent
 * together, so a change of what it is about is one change: `{ attachedMapId: id, attachedArticleId: null, attachedNode: null }`
 */
const attachFields = { attachedMapId: rowId.nullable(), attachedArticleId: rowId.nullable(), attachedNode: z.number().int().positive().nullable() }
const attachRule: FieldsRule = [
  (v) => {
    const sent = [v.attachedMapId, v.attachedArticleId, v.attachedNode].filter((x) => x !== undefined).length
    if (sent === 0) return true
    if (sent !== 3) return false
    if (v.attachedMapId && v.attachedArticleId) return false
    return v.attachedNode === null || !!v.attachedMapId
  },
  { message: 'attachedMapId, attachedArticleId and attachedNode go together (one thing at most; a node only in a map)', path: ['attachedMapId'] },
]

export const noteCreate = z
  .object({ ...own, ...placeFields, ...parentFields, ...attachFields })
  .partial()
  .strict()
  .refine(...needsOneOf(['title', 'content']))
  .refine(...oneParent)
  .refine(...attachRule)
export const noteUpdate = z
  .object({ ...own, ...placeFields, ...parentFields, ...attachFields, visibility: visibilityField, baseVersion })
  .partial()
  .strict()
  .refine(...oneParent)
  .refine(...attachRule)
