// Articles (docs/plans/49): shared, public visibility, versioned, ordered, a Trash, in a project or a folder. Their autolinkers are the
// editors' (the links they made are in the text already): not in lists, not in a reader's copy. GET/POST /api/articles, GET/PATCH/
// DELETE /:id. Deleting one deletes its messages and comments (foreign keys: cascade)
import { articleCreate, articleUpdate } from '@map/shared'
import { articles as t, objectRight } from '../db/schema'
import { belongsTo, defineResource } from '../lib/crud'
import { folders } from './folders'
import { invitationsOf, oneParentAtATime, ownerFieldsOf, placeNew, sharedJson, withPreview } from './objects'
import { projects } from './projects'

export const articles = defineResource({
  name: 'articles',
  table: t,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: articleCreate,
  update: articleUpdate,
  columns: {
    id: t.id,
    title: t.title,
    content: t.content,
    preview: t.preview,
    infobox: t.infobox,
    autolinkers: t.autolinkers,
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
  listColumns: [
    'id',
    'title',
    'preview',
    'infobox',
    'projectId',
    'folderId',
    'pinned',
    'position',
    'archived',
    'visibility',
    'version',
    'editedBy',
    'createdAt',
    'updatedAt',
  ],
  versioned: { column: 'version', fields: ['title', 'content', 'infobox', 'autolinkers'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t), editorFields: ['autolinkers'] },
  relations: {
    project: belongsTo(() => projects, { column: t.projectId, linkable: 'owner' }),
    folder: belongsTo(() => folders, { column: t.folderId, linkable: 'owner' }),
  },
  serverFields: ['preview'],
  hooks: {
    beforeCreate: (ctx, input) => placeNew(ctx, input),
    beforeUpdate: (_ctx, _row, input) => withPreview(oneParentAtATime(input)),
  },
  removeWith: invitationsOf('articles'),
  serialize: sharedJson,
})
