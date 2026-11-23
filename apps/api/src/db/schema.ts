import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, junction, ownerId, ref, table, updatedAt } from '../lib/crud/table'
import { user } from './auth-schema'

// Better Auth's tables (user, session, account, verification) — generated, don't edit by hand
export * from './auth-schema'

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

/**
 * Admin audit log: every change made with admin power (Better Auth's /api/auth/admin/* actions and every
 * write under /api/admin/*). Kept 1 year (the daily cleanup in index.ts). Never stores passwords or tokens.
 */
export const adminAudit = sqliteTable(
  'admin_audit',
  {
    id: text('id').primaryKey(),
    // the admin who did it; kept (set null) if that account is deleted
    actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
    /** e.g. set-role, ban-user, create, update, remove */
    action: text('action').notNull(),
    /** what was changed: "user" for account actions, else the admin resource's name */
    target: text('target').notNull(),
    targetId: text('target_id'),
    /** JSON of the request's fields (secrets removed, capped in size) */
    changes: text('changes'),
    ip: text('ip'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
      .notNull(),
  },
  (t) => [
    index('admin_audit_created_at_idx').on(t.createdAt, t.id), // the audit page (newest first) and the cleanup
    index('admin_audit_target_idx').on(t.target, t.targetId, t.createdAt), // the history of one user or row
  ],
)

// ── Demo feature (docs/crud-frontend-plan.md §8) ─────────────────────────────
// Small real tables that use every part of the reusable CRUD frontend (pages under /demo and
// /admin/demo-announcements). Safe to delete later in 2 commits (docs/crud-frontend.md).

/** A user's project: groups notes (one-to-many) */
export const demoProject = table(
  'demo_project',
  { id: id(), userId: ownerId(), name: text('name').notNull(), createdAt: createdAt() },
  { owner: 'userId', lists: [{ sort: 'createdAt' }, { sort: 'name' }] },
)

/** A user's note: optionally in a project (belongs-to), with tags (many-to-many) */
export const demoNote = table(
  'demo_note',
  {
    id: id(),
    userId: ownerId(),
    projectId: ref('project_id', () => demoProject.id, 'set null'),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    done: integer('done', { mode: 'boolean' }).notNull().default(false),
    /** A web link, checked by safeUrlSchema (https/http only) */
    url: text('url'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  {
    owner: 'userId',
    lists: [
      { sort: 'createdAt' },
      { sort: 'title' },
      // a note's project is always the same user's (linkable 'owner'): the index starts with the
      // project and also serves the foreign key, one index less (lib/crud/table.ts)
      { filter: ['projectId'], sort: 'createdAt', ownerFromFilter: true },
      { filter: ['done'], sort: 'createdAt' },
    ],
  },
)

/** A user's tag (names unique per user) */
export const demoTag = table(
  'demo_tag',
  { id: id(), userId: ownerId(), name: text('name').notNull(), createdAt: createdAt() },
  { owner: 'userId', lists: [{ sort: 'name' }], unique: [['userId', 'name']] },
)

export const demoNoteTag = junction('demo_note_tag', ['noteId', 'note_id', () => demoNote.id], ['tagId', 'tag_id', () => demoTag.id])

/** Admin-only: served at /api/admin/demo-announcements (passkey admins, audit log) */
export const demoAnnouncement = table(
  'demo_announcement',
  { id: id(), title: text('title').notNull(), body: text('body').notNull().default(''), createdAt: createdAt(), updatedAt: updatedAt() },
  { lists: [{ sort: 'createdAt' }] },
)
