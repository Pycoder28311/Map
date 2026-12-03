// TEST-ONLY example tables for the CRUD system. They exist only in the throw-away test database:
// they are not in src/db/schema.ts and their migrations live in test/fixtures/drizzle, which no
// deploy ever applies.
import { integer, text } from 'drizzle-orm/sqlite-core'
import { archived, createdAt, id, junction, ownerId, ref, rights, table, updatedAt } from '../../src/lib/crud/table'

/** owner-only; one-to-many parent of notes; invoices block its deletion (restrict) */
export const project = table(
  'project',
  { id: id(), userId: ownerId(), name: text('name').notNull(), createdAt: createdAt() },
  { owner: 'userId', lists: [{ sort: 'createdAt' }, { sort: 'name' }], unique: [['userId', 'name']] },
)

/** owner-only; belongs to a project (optional); many-to-many tags; one-to-one settings */
export const note = table(
  'note',
  {
    id: id(),
    userId: ownerId(),
    projectId: ref('project_id', () => project.id, 'set null'),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    secret: text('secret'), // never returned (not in the resource's columns)
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    owner: 'userId',
    lists: [{ sort: 'createdAt' }, { sort: 'title' }, { filter: ['projectId'], sort: 'createdAt' }, { filter: ['pinned'], sort: 'createdAt' }],
  },
)

export const tag = table(
  'tag',
  { id: id(), userId: ownerId(), name: text('name').notNull(), createdAt: createdAt() },
  { owner: 'userId', lists: [{ sort: 'name' }], unique: [['userId', 'name']] },
)

export const noteTag = junction('note_tag', ['noteId', 'note_id', () => note.id], ['tagId', 'tag_id', () => tag.id])

/** one-to-one with note (unique noteId) */
export const noteSettings = table(
  'note_settings',
  {
    id: id(),
    userId: ownerId(),
    noteId: ref('note_id', () => note.id, 'cascade'),
    color: text('color').notNull().default('none'),
    createdAt: createdAt(),
  },
  { owner: 'userId', lists: [{ sort: 'createdAt' }], unique: [['noteId']] },
)

/** owner-only; a project can't be deleted while it has invoices */
export const invoice = table(
  'invoice',
  {
    id: id(),
    userId: ownerId(),
    projectId: ref('project_id', () => project.id, 'restrict', { notNull: true }),
    amount: integer('amount').notNull(),
    createdAt: createdAt(),
  },
  { owner: 'userId', lists: [{ filter: ['projectId'], sort: 'createdAt' }] },
)

/** public-owner: everyone reads, owners change their own (admins any) */
export const post = table(
  'post',
  { id: id(), userId: ownerId(), title: text('title').notNull(), createdAt: createdAt() },
  { owner: 'userId', listScope: 'all', lists: [{ sort: 'createdAt' }] },
)

/** public-read: everyone reads, only admins write */
export const category = table(
  'category',
  { id: id(), name: text('name').notNull(), createdAt: createdAt() },
  { lists: [{ sort: 'name' }], unique: [['name']] },
)

/** admin-only */
export const auditEntry = table(
  'audit_entry',
  { id: id(), message: text('message').notNull(), createdAt: createdAt() },
  { lists: [{ sort: 'createdAt' }] },
)

/** owner-only with a Trash (trash: 'archived'); belongs to a project (optional) */
export const folder = table(
  'folder',
  {
    id: id(),
    userId: ownerId(),
    projectId: ref('project_id', () => project.id, 'set null'),
    name: text('name').notNull(),
    archived: archived(),
    createdAt: createdAt(),
  },
  { owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt' }, { filter: ['projectId'], sort: 'createdAt' }] },
)

/** owner-only with a FIXED mixed order: pinned first, then by position (ascending), then id; also newest first */
export const card = table(
  'card',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull(),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    position: text('position').notNull(),
    createdAt: createdAt(),
  },
  {
    owner: 'userId',
    lists: [{ sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] }, { sort: 'createdAt' }],
  },
)

/** owner-only, versioned: title and body are the content (a new version); pinned is not */
export const doc = table(
  'doc',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    version: integer('version').notNull().default(0),
    editedBy: text('edited_by'),
    createdAt: createdAt(),
  },
  { owner: 'userId', lists: [{ sort: 'createdAt' }] },
)

/** Who else may read or edit shared rows (rights(): one table for every shared resource) */
export const objectRight = rights('example_right')

/** access 'shared': with a Trash, public visibility, versions, owner-only and editor-only fields */
export const page = table(
  'page',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    /** the editors' working notes: left out of readers' answers */
    draftNotes: text('draft_notes').notNull().default(''),
    /** the owner's own pin: only they write and see it */
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    visibility: text('visibility', { enum: ['private', 'public'] }).notNull().default('private'),
    archived: archived(),
    version: integer('version').notNull().default(0),
    editedBy: text('edited_by'),
    createdAt: createdAt(),
  },
  { owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt' }] },
)
