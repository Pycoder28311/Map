// Maps (docs/plans/49): shared, public visibility, ordered, a Trash; a title change is a new version. Everything drawn on a map is one
// file in the private BOARDS bucket, read and written by routes/map-files.ts: its key is never sent, its version and size are.
// In a project or a folder. GET/POST /api/maps (?projectId= / ?folderId=), GET/PATCH/DELETE /:id. A map deleted for good takes its file with it
import { mapCreate, mapUpdate } from '@map/shared'
import { maps as t, objectRight } from '../db/schema'
import { belongsTo, defineResource } from '../lib/crud'
import { folders } from './folders'
import { invitationsOf, oneParentAtATime, ownerFieldsOf, placeNew, sharedJson } from './objects'
import { projects } from './projects'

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
    projectId: t.projectId,
    folderId: t.folderId,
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
  // a parent must be one of the caller's own projects or folders
  relations: {
    project: belongsTo(() => projects, { column: t.projectId, linkable: 'owner' }),
    folder: belongsTo(() => folders, { column: t.folderId, linkable: 'owner' }),
  },
  hooks: {
    beforeCreate: (ctx, input) => placeNew(ctx, input),
    beforeUpdate: (_ctx, _row, input) => oneParentAtATime(input),
    // (the remove hooks get the whole stored row: the key too, which is never sent)
    afterRemove: async (ctx, row) => {
      if (typeof row.fileKey === 'string') await ctx.env.BOARDS.delete(row.fileKey)
    },
  },
  removeWith: invitationsOf('maps'),
  serialize: sharedJson,
})
