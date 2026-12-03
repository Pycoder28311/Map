// Maps (docs/plans/49): shared, public visibility, ordered, a Trash; a title change is a new version. Everything drawn on a map is one
// file in the private BOARDS bucket, read and written by routes/map-files.ts: its key is never sent, its version and size are.
// GET/POST /api/maps, GET/PATCH/DELETE /:id. A map deleted for good takes its file with it
import { mapCreate, mapUpdate } from '@map/shared'
import { maps as t, objectRight } from '../db/schema'
import { defineResource } from '../lib/crud'
import { invitationsOf, ownerFieldsOf, placeNew, sharedJson } from './objects'

export const maps = defineResource({
  name: 'maps',
  table: t,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: mapCreate,
  update: mapUpdate,
  columns: {
    id: t.id,
    title: t.title,
    branchOf: t.branchOf,
    fileVersion: t.fileVersion,
    fileSize: t.fileSize,
    savedAt: t.savedAt,
    forkedFrom: t.forkedFrom,
    forkedVersion: t.forkedVersion,
    pinned: t.pinned,
    position: t.position,
    archived: t.archived,
    visibility: t.visibility,
    version: t.version,
    editedBy: t.editedBy,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  },
  versioned: { column: 'version', fields: ['title'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t) },
  hooks: {
    beforeCreate: (ctx, input) => placeNew(ctx, input),
    // (the remove hooks get the whole stored row: the key too, which is never sent)
    afterRemove: async (ctx, row) => {
      if (typeof row.fileKey === 'string') await ctx.env.BOARDS.delete(row.fileKey)
    },
  },
  removeWith: invitationsOf('maps'),
  serialize: sharedJson,
})
