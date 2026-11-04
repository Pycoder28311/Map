import { relations, sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { user } from './auth-schema'

// Better Auth's tables (user, session, account, verification) — generated, don't edit by hand
export * from './auth-schema'

// ── Your tables ─────────────────────────────────────────────────────────────
// After changing anything here: npm run db:generate  →  npm run db:migrate:local

const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull()

/** Example table: notes that belong to a user */
export const note = sqliteTable(
  'note',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('note_user_id_idx').on(t.userId)],
)

/** Files stored in R2: the bytes live in the bucket under `key`, this row is the metadata */
export const file = sqliteTable(
  'file',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    key: text('key').notNull().unique(),
    name: text('name').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('file_user_id_idx').on(t.userId)],
)

export const noteRelations = relations(note, ({ one }) => ({
  user: one(user, { fields: [note.userId], references: [user.id] }),
}))

export const fileRelations = relations(file, ({ one }) => ({
  user: one(user, { fields: [file.userId], references: [user.id] }),
}))
