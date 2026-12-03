// Folders (docs/plans/49): shared, public visibility, versioned, ordered, a Trash, in a project or another folder (never in itself
// or its own subfolders). GET/POST /api/folders (?projectId= / ?folderId=), GET/PATCH/DELETE /:id. Deleting a folder leaves what was
// in it without a parent (the foreign keys: set null)
import { folderCreate, folderUpdate } from '@map/shared'
import { folders as t, objectRight } from '../db/schema'
import { belongsTo, defineResource, type AnyResource } from '../lib/crud'
import { checkFolderCycle, invitationsOf, oneParentAtATime, ownerFieldsOf, placeNew, sharedJson } from './objects'
import { projects } from './projects'

export const folders = defineResource({
  name: 'folders',
  table: t,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: folderCreate,
  update: folderUpdate,
  columns: {
    id: t.id,
    title: t.title,
    description: t.description,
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
  versioned: { column: 'version', fields: ['title', 'description'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t) },
  // a parent must be one of the caller's own projects or folders
  relations: {
    project: belongsTo(() => projects, { column: t.projectId, linkable: 'owner' }),
    // (typed as any resource: a table pointing at itself)
    parent: belongsTo((): AnyResource => folders, { column: t.folderId, linkable: 'owner' }),
  },
  hooks: {
    beforeCreate: (ctx, input) => placeNew(ctx, input),
    beforeUpdate: async (ctx, row, input) => {
      await checkFolderCycle(ctx, row.id, input.folderId)
      return oneParentAtATime(input)
    },
  },
  removeWith: invitationsOf('folders'),
  serialize: sharedJson,
})
