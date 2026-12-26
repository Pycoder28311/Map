// Map's database (docs/plans/48, 49): the D1 database `map-db`, written BackendFormat's way (lib/crud/table.ts): UUID text ids,
// WITHOUT ROWID, indexes generated from the lists the pages use. Migrations: ./drizzle-v2 (`npm run db:generate`). These tables
// replaced the old ones (integer ids, migrations in ./drizzle) in place at the switch-over (docs/plans/54, 2026-12-05)
//
// What changed against the old database, and only this:
//  - every id and every reference to one is a UUID (text); `scripts/migrate-to-v2.ts` writes the new ids and keeps the old ones
//    in `legacy_id` for 60 days
//  - a row's parent is two foreign keys, `project_id` / `folder_id` (at most one set), instead of `object_type` + `object_id`;
//    a note's attachment is `attached_map_id` / `attached_article_id` (+ `attached_node`, a node id inside the map's board file,
//    unchanged): deleting the parent or the attached thing clears the link (docs/plans/47 G8, G9)
//  - a map's `branch_of` is the first map's id, or '' for "not a branch" (was 0)
//  - every date is in milliseconds (BackendFormat's createdAt / updatedAt; the script multiplies the old seconds by 1000)
//  - `object_right` (BackendFormat's rights table: `resource` + `row_id`) replaces `object_rights`; `file` (BackendFormat's)
//    replaces `images`. Deleting a shared row deletes its rights and invitations in the same batch (src/resources), so the
//    cleanup triggers are gone
import { INVITABLE, INVITATION_STATUSES, INVITATION_TYPES } from '@map/shared'
import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { archived, createdAt, id, ownerId, ref, rights, table, updatedAt } from '../lib/crud/table'
import { user } from './auth-schema'

// Better Auth's tables (user, session, account, verification, passkey): copied as they are (their ids are text already)
export * from './auth-schema'

/** `'a', 'b'` for a CHECK: the list is code, never user input */
const sqlList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(', '))

/**
 * Security log: sign-ins, failed sign-ins, password changes… Shown to the user on their account
 * page and kept 90 days (the daily cleanup in index.ts). Never stores passwords, tokens or codes.
 */
export const authEvent = sqliteTable(
  'auth_event',
  {
    id: text('id').primaryKey(),
    // null when it isn't tied to an account; kept (set null) if the account is deleted
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    type: text('type', {
      enum: [
        'sign_up',
        'sign_in',
        'sign_in_failed',
        'password_changed',
        'password_reset',
        'email_verified',
        'passkey_added',
        'passkey_removed',
      ],
    }).notNull(),
    /** e.g. the sign-in method: email, email-code, google */
    detail: text('detail'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (t) => [
    index('auth_event_user_id_created_at_idx').on(t.userId, t.createdAt, t.id), // the account page's list
    index('auth_event_created_at_idx').on(t.createdAt), // the daily cleanup
  ],
)

// ── The columns every object table has ───────────────────────────────────────────────────────────────────────────────────────────

/** Pinned first, then by position (a fractional-indexing key, shared/position.ts), then id: every object list */
const ORDERED = { sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] } as const

const pinned = () => integer('pinned', { mode: 'boolean' }).notNull().default(false)
// The server always sets it; the default only matters to raw SQL
const position = () => text('position').notNull().default('a0')
/** Shared rows (docs/plans/34): who else may read them is in object_right; `public` = anyone signed in may read */
const visibility = () => text('visibility', { enum: ['private', 'public'] }).notNull().default('private')
/** +1 with every content change (docs/plans/47 G3): what a save says it replaces */
const version = () => integer('version').notNull().default(0)
/** Who saved the last version (no foreign key: it only names who saved, on a conflict) */
const editedBy = () => text('edited_by')

/** Explore (docs/plans/41): the public rows not in the Trash, newest first, across owners (the /explore route) */
const exploreIndex = (name: string, t: Record<string, AnySQLiteColumn>) =>
  index(`${name}_explore_idx`).on(t.visibility!, t.archived!, t.createdAt!, t.id!)

/** At most one parent: a project or a folder */
const oneParent = (name: string, t: Record<string, AnySQLiteColumn>) =>
  check(`${name}_one_parent`, sql`${t.projectId} IS NULL OR ${t.folderId} IS NULL`)

// ── Objects ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const projects = table(
  'projects',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    preview: text('preview').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
    visibility: visibility(),
    version: version(),
    editedBy: editedBy(),
    pinned: pinned(),
    position: position(),
  },
  { owner: 'userId', trash: 'archived', lists: [ORDERED], extra: (t) => [exploreIndex('projects', t)] },
)

export const folders = table(
  'folders',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull().default(''),
    description: text('description').notNull().default(''),
    projectId: ref('project_id', () => projects.id, 'set null'),
    // its parent folder (a cycle is refused by the folders resource, docs/plans/49)
    folderId: ref('folder_id', (): AnySQLiteColumn => folders.id, 'set null'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
    visibility: visibility(),
    version: version(),
    editedBy: editedBy(),
    pinned: pinned(),
    position: position(),
  },
  {
    owner: 'userId',
    trash: 'archived',
    lists: [ORDERED, { filter: ['projectId'], ...ORDERED }, { filter: ['folderId'], ...ORDERED }],
    extra: (t) => [oneParent('folders', t), exploreIndex('folders', t)],
  },
)

export const notes = table(
  'notes',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    preview: text('preview').notNull().default(''),
    projectId: ref('project_id', () => projects.id, 'set null'),
    folderId: ref('folder_id', () => folders.id, 'set null'),
    // What the note is about (docs/plans/38): one map (or a node of it: `attached_node`) or one article at most
    attachedMapId: ref('attached_map_id', (): AnySQLiteColumn => maps.id, 'set null'),
    attachedArticleId: ref('attached_article_id', (): AnySQLiteColumn => articles.id, 'set null'),
    attachedNode: integer('attached_node'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
    visibility: visibility(),
    version: version(),
    editedBy: editedBy(),
    pinned: pinned(),
    position: position(),
  },
  {
    owner: 'userId',
    trash: 'archived',
    // a map's or an article's notes are read through the attached_* foreign-key indexes (few rows each)
    lists: [ORDERED, { filter: ['projectId'], ...ORDERED }, { filter: ['folderId'], ...ORDERED }],
    extra: (t) => [
      oneParent('notes', t),
      check('notes_one_attachment', sql`${t.attachedMapId} IS NULL OR ${t.attachedArticleId} IS NULL`),
      check('notes_node_on_a_map', sql`${t.attachedNode} IS NULL OR ${t.attachedMapId} IS NOT NULL`),
    ],
  },
)

export const articles = table(
  'articles',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    preview: text('preview').notNull().default(''),
    infobox: text('infobox', { mode: 'json' }).notNull().default({ image: null, name: '', rows: [] }),
    autolinkers: text('autolinkers', { mode: 'json' }).notNull().default([]),
    projectId: ref('project_id', () => projects.id, 'set null'),
    folderId: ref('folder_id', () => folders.id, 'set null'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
    visibility: visibility(),
    version: version(),
    editedBy: editedBy(),
    pinned: pinned(),
    position: position(),
  },
  {
    owner: 'userId',
    trash: 'archived',
    lists: [ORDERED, { filter: ['projectId'], ...ORDERED }, { filter: ['folderId'], ...ORDERED }],
    extra: (t) => [oneParent('articles', t), exploreIndex('articles', t)],
  },
)

// A map (docs/plans/38): its name and branch group here; everything drawn on it is one file in the BOARDS bucket
export const maps = table(
  'maps',
  {
    id: id(),
    userId: ownerId(),
    title: text('title').notNull().default(''),
    // the first map of its branch group ('' = not a branch); no foreign key, in no index (its update is one write)
    branchOf: text('branch_of').notNull().default(''),
    // null: never saved (an empty board)
    fileKey: text('file_key'),
    fileVersion: integer('file_version').notNull().default(0),
    fileSize: integer('file_size').notNull().default(0),
    savedAt: integer('saved_at', { mode: 'timestamp_ms' }),
    // the map it was branched from and that map's version then (no foreign key: it may be deleted)
    forkedFrom: text('forked_from'),
    forkedVersion: integer('forked_version'),
    // In a project or a folder (at most one: the zod schema and the resource see to it). No CHECK: adding one would rebuild this
    // table, and dropping the old one would clear every note's attached_map_id
    projectId: ref('project_id', () => projects.id, 'set null'),
    folderId: ref('folder_id', () => folders.id, 'set null'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
    visibility: visibility(),
    version: version(),
    editedBy: editedBy(),
    pinned: pinned(),
    position: position(),
  },
  {
    owner: 'userId',
    trash: 'archived',
    lists: [ORDERED, { filter: ['projectId'], ...ORDERED }, { filter: ['folderId'], ...ORDERED }],
    extra: (t) => [exploreIndex('maps', t)],
  },
)

// A saved pane layout (the sidebar's Layouts section). Newest first. Panes name objects by key (`note:<id>`)
export const layouts = table(
  'layouts',
  {
    id: id(),
    userId: ownerId(),
    template: text('template').notNull().default('1'),
    splitX: integer('split_x').notNull().default(500),
    splitY: integer('split_y').notNull().default(500),
    splitX2: integer('split_x2').notNull().default(0),
    splitY2: integer('split_y2').notNull().default(0),
    panelA: text('panel_a').notNull().default(''),
    panelB: text('panel_b').notNull().default(''),
    panelC: text('panel_c').notNull().default(''),
    panelD: text('panel_d').notNull().default(''),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archived: archived(),
  },
  // newest first (was id DESC: random UUIDs have no order, so the creation time orders them)
  { owner: 'userId', trash: 'archived', lists: [{ sort: 'createdAt', dir: 'desc' }] },
)

// ── Sharing (docs/plans/34, 47 G1): who else may read or edit a row; the owner has no row here ─────────────────────────────────

/** `resource` is the table's name (projects, notes, folders, articles, maps), `row_id` the row's id */
export const objectRight = rights('object_right')

// ── Follows (docs/plans/40) ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const follows = table(
  'follows',
  {
    id: id(),
    followerId: ref('follower_id', () => user.id, 'cascade'),
    // a plain foreign key: its index is follows_followee_idx below (which also serves the cascade)
    followeeId: text('followee_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  {
    owner: 'followerId',
    // the people I follow, newest first; the unique pair answers "do I follow them?"
    lists: [{ sort: 'createdAt', dir: 'desc' }],
    unique: [['followerId', 'followeeId']],
    extra: (t) => [
      check('follows_not_self', sql`${t.followerId} <> ${t.followeeId}`),
      // a person's followers, newest first, and their count (the /follows routes: someone else's list)
      index('follows_followee_idx').on(t.followeeId!, t.createdAt!, t.id!),
    ],
  },
)

// ── Invitations (docs/plans/40): one table for every kind (shared/src/invitations.ts) ────────────────────────────────────────────

export const invitations = table(
  'invitations',
  {
    id: id(),
    type: text('type').notNull(),
    senderId: ref('sender_id', () => user.id, 'cascade'),
    // a plain foreign key: its index is invitations_recipient_idx below (which also serves the cascade)
    recipientId: text('recipient_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // what it is about (a kind about no item leaves both empty): a table name and a row id. No foreign key can point at four
    // tables: deleting the row deletes its invitations in the same batch (plan 49)
    objectType: text('object_type'),
    objectId: text('object_id'),
    // the kind's own values (collaboration: { role }), checked by its zod schema
    payload: text('payload', { mode: 'json' }).notNull().default({}),
    status: text('status').notNull().default('pending'),
    createdAt: createdAt(),
    answeredAt: integer('answered_at', { mode: 'timestamp_ms' }),
  },
  {
    owner: 'senderId',
    // the sender's invitations of an item (its privacy panel; the ones to cancel when they unfollow the recipient)
    lists: [{ filter: ['objectType', 'objectId', 'status'], sort: 'createdAt' }],
    extra: (t) => [
      // the inbox (pending first, newest first) and its badge's count: the recipient's own route
      index('invitations_recipient_idx').on(t.recipientId!, t.status!, t.createdAt!, t.id!),
      // one pending invitation of a kind per item and person (a new one after a decline is fine)
      uniqueIndex('invitations_pending_once')
        .on(t.type!, t.objectType!, t.objectId!, t.recipientId!)
        .where(sql`${t.status} = 'pending'`),
      check('invitations_type', sql`${t.type} IN (${sqlList(INVITATION_TYPES)})`),
      check('invitations_status', sql`${t.status} IN (${sqlList(INVITATION_STATUSES)})`),
      check('invitations_object', sql`${t.objectType} IS NULL OR ${t.objectType} IN (${sqlList(INVITABLE)})`),
      check('invitations_object_pair', sql`(${t.objectType} IS NULL) = (${t.objectId} IS NULL)`),
      check('invitations_not_self', sql`${t.senderId} <> ${t.recipientId}`),
    ],
  },
)

// ── An article's messages (docs/plans/34), their replies (37) and the comments below it (37) ───────────────────────────────────

export const messages = table(
  'messages',
  {
    id: id(),
    articleId: ref('article_id', () => articles.id, 'cascade'),
    // the author; null once their account is deleted ("Deleted user")
    userId: ref('user_id', () => user.id, 'set null'),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    doneBy: ref('done_by', () => user.id, 'set null'),
    // done = done_at set (it stays when the account of who pressed Done is deleted)
    doneAt: integer('done_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    // an article's messages, newest first: everyone's (the article's editors read them)
    listScope: 'all',
    lists: [{ filter: ['articleId'], sort: 'createdAt', dir: 'desc' }],
    extra: (t) => [check('messages_not_empty', sql`${t.title} <> '' OR ${t.content} <> ''`)],
  },
)

export const messageReplies = table(
  'message_replies',
  {
    id: id(),
    messageId: ref('message_id', () => messages.id, 'cascade'),
    userId: ref('user_id', () => user.id, 'set null'),
    content: text('content').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    listScope: 'all',
    lists: [{ filter: ['messageId'], sort: 'createdAt', dir: 'desc' }],
    extra: (t) => [check('message_replies_not_empty', sql`trim(${t.content}) <> ''`)],
  },
)

export const comments = table(
  'comments',
  {
    id: id(),
    articleId: ref('article_id', () => articles.id, 'cascade'),
    userId: ref('user_id', () => user.id, 'set null'),
    // the comment it answers (null: a top comment). Deleting a comment deletes every level under it
    parentId: ref('parent_id', (): AnySQLiteColumn => comments.id, 'cascade', { notNull: false }),
    // 1 (a top comment) to 5: kept, so a reply's level is known without reading its parents
    depth: integer('depth').notNull().default(1),
    content: text('content').notNull(),
    // its direct replies ("Show 3 replies" without reading them)
    replyCount: integer('reply_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    listScope: 'all',
    // an article's top comments (parent_id IS NULL, newest first) and a comment's replies (oldest first): one index
    lists: [{ filter: ['articleId', 'parentId'], sort: 'createdAt' }],
    extra: (t) => [
      check('comments_depth', sql`${t.depth} BETWEEN 1 AND 5`),
      check('comments_not_empty', sql`trim(${t.content}) <> ''`),
    ],
  },
)

// ── Uploaded files (BackendFormat's, docs/plans/50): the images of notes, articles and maps. The bytes are in the FILES bucket ──

export const file = table(
  'file',
  {
    id: id(),
    userId: ownerId(),
    /** 'image' or 'document' (site.uploads; the type is read from the file's first bytes) */
    kind: text('kind', { enum: ['image', 'document'] }).notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    /** the name it had on the uploader's computer (shown in lists; never used as a path) */
    name: text('name').notNull(),
    createdAt: createdAt(),
  },
  { owner: 'userId', lists: [{ sort: 'createdAt' }] },
)

// ── Old ids (docs/plans/43 P7): old URLs, layouts and browser storage are translated for 60 days, then the table is dropped ──────

export const legacyId = sqliteTable(
  'legacy_id',
  {
    /** the table's name (projects, notes, …, images) */
    table: text('table').notNull(),
    oldId: integer('old_id').notNull(),
    newId: text('new_id').notNull(),
    /** the row's owner, so a lookup answers only the caller's rows or rows they may read (plan 49) */
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.table, t.oldId] }), index('legacy_id_user_id_idx').on(t.userId)],
)
