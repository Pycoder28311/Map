// TEST-ONLY resources over the example tables (see schema.ts)
import { z } from 'zod'
import { belongsTo, defineResource, hasMany, hasOne, manyToMany, type AnyResource } from '../../src/lib/crud'
import { auditEntry, card, category, doc, objectRight, page, folder, invoice, note, noteSettings, noteTag, post, project, tag } from './schema'

const shortId = z.string().min(1).max(64)

const projectCreate = z.object({ name: z.string().trim().min(1).max(80) }).strict()
export const projects = defineResource({
  name: 'projects',
  table: project,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: projectCreate,
  update: projectCreate.partial(),
  columns: { id: project.id, name: project.name, createdAt: project.createdAt },
  relations: {
    notes: hasMany((): AnyResource => notes, { column: note.projectId, limit: 3 }),
    folders: hasMany((): AnyResource => folders, { column: folder.projectId, limit: 5 }),
    lightNotes: hasMany((): AnyResource => notesLight, { column: note.projectId, limit: 5 }),
  },
  includable: ['notes', 'folders', 'lightNotes'],
})

const noteCreate = z
  .object({
    title: z.string().trim().min(1).max(120),
    body: z.string().max(5000).optional(),
    pinned: z.boolean().optional(),
    projectId: shortId.nullable().optional(),
    tagIds: z.array(shortId).max(50).optional(),
  })
  .strict()
export const notes = defineResource({
  name: 'notes',
  table: note,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: noteCreate,
  update: noteCreate.partial(),
  columns: {
    id: note.id,
    title: note.title,
    body: note.body,
    pinned: note.pinned,
    projectId: note.projectId,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  },
  relations: {
    project: belongsTo((): AnyResource => projects, { column: note.projectId, linkable: 'owner' }),
    settings: hasOne((): AnyResource => settings, { column: noteSettings.noteId }),
    tags: manyToMany((): AnyResource => tags, { through: noteTag, from: noteTag.noteId, to: noteTag.tagId, input: 'tagIds', max: 5, linkable: 'owner' }),
  },
  includable: ['project', 'settings', 'tags'],
})

const tagCreate = z.object({ name: z.string().trim().min(1).max(40) }).strict()
export const tags = defineResource({
  name: 'tags',
  table: tag,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: tagCreate,
  update: tagCreate.partial(),
  columns: { id: tag.id, name: tag.name },
})

/** The same tags with only some operations: no "get" (GET /:id), so its route and types don't exist */
export const tagsNoGet = defineResource({
  name: 'tags-no-get',
  table: tag,
  access: 'owner',
  operations: ['list', 'create', 'update', 'remove'],
  create: tagCreate,
  update: tagCreate.partial(),
  columns: { id: tag.id, name: tag.name },
})

const settingsCreate = z.object({ noteId: shortId, color: z.enum(['none', 'red', 'blue']).optional() }).strict()
export const settings = defineResource({
  name: 'settings',
  table: noteSettings,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: settingsCreate,
  update: z.object({ color: z.enum(['none', 'red', 'blue']) }).partial().strict(),
  columns: { id: noteSettings.id, noteId: noteSettings.noteId, color: noteSettings.color },
  relations: { note: belongsTo((): AnyResource => notes, { column: noteSettings.noteId, linkable: 'owner' }) },
})

const invoiceCreate = z.object({ projectId: shortId, amount: z.number().int().min(0).max(1_000_000) }).strict()
export const invoices = defineResource({
  name: 'invoices',
  table: invoice,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: invoiceCreate,
  update: invoiceCreate.pick({ amount: true }).partial().strict(),
  columns: { id: invoice.id, projectId: invoice.projectId, amount: invoice.amount },
  relations: { project: belongsTo((): AnyResource => projects, { column: invoice.projectId, linkable: 'owner' }) },
})

const postCreate = z.object({ title: z.string().trim().min(1).max(120) }).strict()
export const posts = defineResource({
  name: 'posts',
  table: post,
  access: 'public-owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: postCreate,
  update: postCreate.partial(),
  columns: { id: post.id, title: post.title, createdAt: post.createdAt },
})

const categoryCreate = z.object({ name: z.string().trim().min(1).max(40) }).strict()
export const categories = defineResource({
  name: 'categories',
  table: category,
  access: 'public-read',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: categoryCreate,
  update: categoryCreate.partial(),
  columns: { id: category.id, name: category.name },
})

const auditCreate = z.object({ message: z.string().min(1).max(200) }).strict()
export const audit = defineResource({
  name: 'audit',
  table: auditEntry,
  access: 'admin',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: auditCreate,
  update: auditCreate.partial(),
  columns: { id: auditEntry.id, message: auditEntry.message },
})

/** Same posts, cached at Cloudflare for 60 s. `viewer` proves cached copies are built as anonymous */
export const cachedPosts = defineResource({
  name: 'cached-posts',
  table: post,
  access: 'public-owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: postCreate,
  update: postCreate.partial(),
  columns: { id: post.id, title: post.title, createdAt: post.createdAt },
  cache: { maxAge: 60, browserMaxAge: 10 },
  serialize: (row, ctx) => ({ ...row, viewer: ctx.user ? 'signed-in' : 'anonymous' }),
})

/** A table with a Trash: lists show the rows not in it; ?archived=true shows the Trash */
const folderCreate = z.object({ name: z.string().trim().min(1).max(80), projectId: shortId.nullable().optional() }).strict()
export const folders = defineResource({
  name: 'folders',
  table: folder,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: folderCreate,
  update: folderCreate.extend({ archived: z.boolean() }).partial(),
  columns: { id: folder.id, name: folder.name, projectId: folder.projectId, archived: folder.archived, createdAt: folder.createdAt },
  relations: { project: belongsTo((): AnyResource => projects, { column: folder.projectId, linkable: 'owner' }) },
})

/** A fixed mixed order (pinned first, then position); `position` is not returned, so the cursor reads it hidden */
const cardCreate = z.object({ title: z.string().min(1).max(80), pinned: z.boolean().optional(), position: z.string().min(1).max(40) }).strict()
export const cards = defineResource({
  name: 'cards',
  table: card,
  access: 'owner',
  operations: ['list', 'create', 'update'],
  create: cardCreate,
  update: cardCreate.partial(),
  columns: { id: card.id, title: card.title, pinned: card.pinned, createdAt: card.createdAt },
})

/** The same notes whose lists leave out the (long) body: listColumns */
export const notesLight = defineResource({
  name: 'notes-light',
  table: note,
  access: 'owner',
  operations: ['list', 'get'],
  create: noteCreate.omit({ tagIds: true }),
  update: noteCreate.omit({ tagIds: true }).partial(),
  columns: { id: note.id, title: note.title, body: note.body, projectId: note.projectId, createdAt: note.createdAt },
  listColumns: ['id', 'title', 'projectId', 'createdAt'],
})

/** Versioned: a change of title or body makes a new version; baseVersion → 409 when someone saved in between */
const docCreate = z.object({ title: z.string().min(1).max(80), body: z.string().max(5000).optional(), pinned: z.boolean().optional() }).strict()
export const docs = defineResource({
  name: 'docs',
  table: doc,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update'],
  create: docCreate,
  update: docCreate.partial().extend({ baseVersion: z.number().int().min(0).optional() }),
  columns: { id: doc.id, title: doc.title, body: doc.body, pinned: doc.pinned, version: doc.version, editedBy: doc.editedBy },
  versioned: { column: 'version', fields: ['title', 'body'], editedBy: 'editedBy' },
  // who saved last stays private: the answer only says whether it was the caller
  serialize: ({ editedBy, ...row }, ctx) => ({ ...row, editedByMe: editedBy !== null && editedBy === ctx.user?.id }),
})

/** Shared rows: readers open them, editors change their content, everything else stays the owner's */
const pageCreate = z
  .object({ title: z.string().min(1).max(80), body: z.string().max(5000).optional(), draftNotes: z.string().max(500).optional() })
  .strict()
export const pages = defineResource({
  name: 'pages',
  table: page,
  access: 'shared',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: pageCreate,
  update: pageCreate
    .extend({ pinned: z.boolean(), visibility: z.enum(['private', 'public']), archived: z.boolean(), baseVersion: z.number().int().min(0) })
    .partial(),
  columns: {
    id: page.id,
    title: page.title,
    body: page.body,
    draftNotes: page.draftNotes,
    pinned: page.pinned,
    visibility: page.visibility,
    archived: page.archived,
    version: page.version,
  },
  versioned: { column: 'version', fields: ['title', 'body', 'draftNotes'], editedBy: 'editedBy' },
  shared: { rights: objectRight, visibility: 'visibility', ownerFields: ['pinned', 'visibility', 'archived'], editorFields: ['draftNotes'] },
})

export const allResources = [projects, notes, tags, tagsNoGet, settings, invoices, posts, categories, audit, cachedPosts, folders, cards, notesLight, docs, pages]
