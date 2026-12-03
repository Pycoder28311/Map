// Saved pane layouts (the sidebar's Layouts section; docs/plans/49): the owner's only, newest first, a Trash. GET/POST /api/layouts,
// PATCH/DELETE /:id (no page opens one by id: the list has them all)
import { layoutCreate, layoutUpdate } from '@map/shared'
import { layouts as t } from '../db/schema'
import { defineResource } from '../lib/crud'

export const layouts = defineResource({
  name: 'layouts',
  table: t,
  access: 'owner',
  operations: ['list', 'create', 'update', 'remove'],
  create: layoutCreate,
  update: layoutUpdate,
  columns: {
    id: t.id,
    template: t.template,
    splitX: t.splitX,
    splitY: t.splitY,
    splitX2: t.splitX2,
    splitY2: t.splitY2,
    panelA: t.panelA,
    panelB: t.panelB,
    panelC: t.panelC,
    panelD: t.panelD,
    archived: t.archived,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  },
})
