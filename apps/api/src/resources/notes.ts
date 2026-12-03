// Notes (docs/plans/49): shared (not public: notes are personal; their people keep reading them), versioned, ordered, a Trash, in a
// project or a folder, and about one map (or a node of it) or one article. GET/POST /api/notes, GET/PATCH/DELETE /:id. A map's or an
// article's notes: ?attachedMapId= / ?attachedArticleId= are not lists of their own (few rows each, read by the app from the list)
import { noteCreate, noteUpdate } from '@map/shared'
import { notes as t, objectRight } from '../db/schema'
import { accessOf, belongsTo, defineResource, type CrudCtx } from '../lib/crud'
import { HttpError } from '../lib/errors'
import { articles } from './articles'
import { folders } from './folders'
import { maps } from './maps'
import { invitationsOf, oneParentAtATime, ownerFieldsOf, placeNew, sharedJson, withPreview } from './objects'
import { projects } from './projects'

/** A note can be about an article the caller may read (theirs, shared with them, or public): one read */
async function checkArticle(ctx: CrudCtx, articleId: unknown) {
  if (typeof articleId !== 'string') return
  if (!(await accessOf(articles, ctx, articleId))) {
    throw new HttpError(400, 'INVALID_REFERENCE', 'A linked item does not exist.', [{ path: 'attachedArticleId', message: 'Not found' }])
  }
}

export const notes = defineResource({
  name: 'notes',
  table: t,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: noteCreate,
  update: noteUpdate,
  columns: {
    id: t.id,
    title: t.title,
    content: t.content,
    preview: t.preview,
    projectId: t.projectId,
    folderId: t.folderId,
    attachedMapId: t.attachedMapId,
    attachedArticleId: t.attachedArticleId,
    attachedNode: t.attachedNode,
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
    'projectId',
    'folderId',
    'attachedMapId',
    'attachedArticleId',
    'attachedNode',
    'pinned',
    'position',
    'archived',
    'visibility',
    'version',
    'editedBy',
    'createdAt',
    'updatedAt',
  ],
  versioned: { column: 'version', fields: ['title', 'content'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ownerFieldsOf(t) },
  relations: {
    project: belongsTo(() => projects, { column: t.projectId, linkable: 'owner' }),
    folder: belongsTo(() => folders, { column: t.folderId, linkable: 'owner' }),
    // a map it is about must be the caller's own (its article: checked below, any article they may read)
    map: belongsTo(() => maps, { column: t.attachedMapId, linkable: 'owner' }),
  },
  serverFields: ['preview'],
  hooks: {
    beforeCreate: async (ctx, input) => {
      await checkArticle(ctx, input.attachedArticleId)
      return placeNew(ctx, input)
    },
    beforeUpdate: async (ctx, _row, input) => {
      await checkArticle(ctx, input.attachedArticleId)
      return withPreview(oneParentAtATime(input))
    },
  },
  removeWith: invitationsOf('notes'),
  serialize: sharedJson,
})
