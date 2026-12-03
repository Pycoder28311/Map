// The articles API (apps/api/src/resources/articles.ts): what a client may send
import { z } from 'zod'
import { DATA } from './data.config'
import { baseVersion, needsOneOf, oneParent, parentFields, placeFields, visibilityField } from './objects'

const f = DATA.articles.fields
const own = { title: f.title.zod, content: f.content.zod, infobox: f.infobox.zod, autolinkers: f.autolinkers.zod }

export const articleCreate = z
  .object({ ...own, ...placeFields, ...parentFields })
  .partial()
  .strict()
  .refine(...needsOneOf(['title', 'content']))
  .refine(...oneParent)
export const articleUpdate = z
  .object({ ...own, ...placeFields, ...parentFields, visibility: visibilityField, baseVersion })
  .partial()
  .strict()
  .refine(...oneParent)
