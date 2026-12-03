// The layouts API (apps/api/src/resources/layouts.ts): what a client may send
import { z } from 'zod'
import { DATA } from './data.config'
import { needsOneOf } from './objects'

const f = DATA.layouts.fields
const own = {
  template: f.template.zod,
  splitX: f.splitX.zod,
  splitY: f.splitY.zod,
  splitX2: f.splitX2.zod,
  splitY2: f.splitY2.zod,
  panelA: f.panelA.zod,
  panelB: f.panelB.zod,
  panelC: f.panelC.zod,
  panelD: f.panelD.zod,
  archived: z.boolean(),
}

export const layoutCreate = z
  .object(own)
  .partial()
  .strict()
  .refine(...needsOneOf(['panelA']))
export const layoutUpdate = z.object(own).partial().strict()
