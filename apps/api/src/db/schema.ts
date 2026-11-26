import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { createdAt, id, ownerId, table } from '../lib/crud/table'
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
 * Uploaded files (src/routes/files.ts). The bytes live in R2 under the row's id; this row says who
 * uploaded it, so they can list and delete their files and the per-user limit can be counted.
 * The id is a random UUID: the file's public address (/api/files/<id>) can't be guessed.
 */
export const file = table(
  'file',
  {
    id: id(),
    userId: ownerId(),
    /** 'image' or 'document' (site.uploads; the type is read from the file's first bytes) */
    kind: text('kind', { enum: ['image', 'document'] }).notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    /** The name it had on the uploader's computer (shown in lists; never used as a path) */
    name: text('name').notNull(),
    createdAt: createdAt(),
  },
  { owner: 'userId', lists: [{ sort: 'createdAt' }] },
)
