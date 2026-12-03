// Projects (docs/plans/49): shared, public visibility, versioned, ordered, a Trash. GET/POST /api/projects, GET/PATCH/DELETE /:id
import { projectCreate, projectUpdate } from '@map/shared'
import { objectRight, projects as t } from '../db/schema'
import { defineResource } from '../lib/crud'
import { invitationsOf, ownerFieldsOf, placeNew, sharedJson, withPreview } from './objects'

export const projects = defineResource({
  name: 'projects',
  table: t,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: projectCreate,
  update: projectUpdate,
  columns: {
    id: t.id,
    title: t.title,
    content: t.content,
    preview: t.preview,
    pinned: t.pinned,
    position: t.position,
    archived: t.archived,
    visibility: t.visibility,
    version: t.version,
    editedBy: t.editedBy,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  },
  // lists send the preview instead of the text (up to 100 KB of HTML each)
  listColumns: ['id', 'title', 'preview', 'pinned', 'position', 'archived', 'visibility', 'version', 'editedBy', 'createdAt', 'updatedAt'],
  versioned: { column: 'version', fields: ['title', 'content'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t) },
  serverFields: ['preview'],
  hooks: {
    beforeCreate: (ctx, input) => placeNew(ctx, input),
    beforeUpdate: (_ctx, _row, input) => withPreview(input),
  },
  removeWith: invitationsOf('projects'),
  serialize: sharedJson,
})
