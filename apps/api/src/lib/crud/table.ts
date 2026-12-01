// Table helpers for the CRUD system. A table declares the queries it allows (`lists`), and the
// indexes are GENERATED from them, so every allowed list/filter/sort has an index behind it and
// no index exists that nothing uses (each index costs a write on every insert/delete).
import { getTableColumns, sql } from 'drizzle-orm'
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
  type SQLiteColumnBuilderBase,
  type SQLiteTableExtraConfigValue,
  type SQLiteTableWithColumns,
} from 'drizzle-orm/sqlite-core'
import { user } from '../../db/auth-schema'

export type SortDir = 'asc' | 'desc'

/** One allowed list query: equality filters + one sort column (always paginated by cursor) */
export type ListSpec<K extends string = string> = {
  filter?: readonly K[]
  sort: K
  /**
   * A FIXED order: `sort` always goes this way, and the request can't choose (no ?sort, or exactly
   * ?sort=<sort> / ?sort=-<sort> matching `dir`). Without it the request picks the direction.
   */
  dir?: SortDir
  /**
   * More sort columns after `sort`, each with its own direction, e.g. pinned rows first, then by
   * position: `{ sort: 'pinned', dir: 'desc', then: [{ key: 'position', dir: 'asc' }] }`. Needs
   * `dir`. `id` breaks the last ties, in the direction of the last key. The index stores the
   * columns in exactly these directions, so mixed orders are read from it without sorting.
   */
  then?: readonly { key: K; dir: SortDir }[]
  /**
   * The ONE filter is a link to a row of the same owner (e.g. a note's own project:
   * `belongsTo(…, { linkable: 'owner' })`, checked when the resource is defined). Every row with
   * that value belongs to one user, so the index can start with the filter instead of the owner:
   * (projectId, sort, id). It then also serves the foreign key, which saves one index (one write
   * per insert / delete). The owner condition stays in every query; only the index changes.
   */
  ownerFromFilter?: boolean
}

export type TableOptions<K extends string = string> = {
  /** Column holding the owning user's id (set with ownerId()); owner-only tables need it */
  owner?: K
  /**
   * 'owner' (default when `owner` is set): every list shows one user's rows, so indexes start with
   * the owner column. 'all': lists show everyone's rows (public tables), so they don't.
   */
  listScope?: 'owner' | 'all'
  /** The list queries this table allows. Each one becomes an index */
  lists: readonly ListSpec<K>[]
  /** Column groups that must be unique, e.g. [['userId', 'slug']] */
  unique?: readonly (readonly K[])[]
  /**
   * The Trash: a boolean column (made with archived()) that marks rows moved to the Trash. Every list
   * then shows only the rows NOT in the Trash, unless the request asks `?<column>=true` (the Trash
   * itself). The column is added to every list's index (right after the owner), so both stay indexed.
   * Moving a row to the Trash and back is a normal update of the column; `remove` deletes for good.
   */
  trash?: K
  /**
   * What the options can't say, written with Drizzle's own builders: CHECK constraints (e.g. "not
   * yourself", "at most one parent"), and an index for a route of the site's own that no list
   * describes (e.g. a partial unique index, or a public page read across owners). Each such index
   * costs a write on every insert / delete: write next to it which query uses it.
   */
  extra?: (cols: Record<K, AnySQLiteColumn>) => SQLiteTableExtraConfigValue[]
}

/** An index to create: column KEYS (TypeScript names), in order; `desc`: the ones stored descending */
export type IndexPlan = { columns: string[]; unique: boolean; desc?: string[] }

/** The sort keys of a list with a fixed order (`dir`), `id` last; null when the request chooses the direction */
export function fixedOrder(list: ListSpec): { key: string; dir: SortDir }[] | null {
  if (!list.dir) return null
  const keys = [{ key: list.sort, dir: list.dir }, ...(list.then ?? [])]
  return [...keys, { key: 'id', dir: keys[keys.length - 1]!.dir }]
}

export type TableInfo = {
  name: string
  options: TableOptions
  /** Columns that are foreign keys (created with ownerId() or ref()) */
  foreignKeys: string[]
  indexes: IndexPlan[]
}

export type AnyTable = SQLiteTableWithColumns<any>

const FOREIGN_KEY_BUILDERS = new WeakSet<object>()
/** Every table made by table() / junction(): they are all WITHOUT ROWID (scripts/generate-migration.mjs) */
export const CRUD_TABLE_NAMES = new Set<string>()
const TABLE_INFO = new WeakMap<object, TableInfo>()

// ── Column helpers ────────────────────────────────────────────────────────────

/** UUID text primary key, generated in code (so related rows can be written in the same batch) */
export const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

/** The owning user. Deleting the user deletes these rows (cascade) */
export const ownerId = () => {
  const col = text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' })
  FOREIGN_KEY_BUILDERS.add(col)
  return col
}

type OnDelete = 'cascade' | 'set null' | 'restrict'

/**
 * A foreign key to another table's id. `onDelete`:
 * - 'cascade'  — this row can't exist without the other one (deleted with it)
 * - 'set null' — the link is optional (cleared when the other row is deleted)
 * - 'restrict' — the other row can't be deleted while this row points to it (API answers 409)
 *
 * 'cascade' is NOT NULL unless `notNull: false` says otherwise: an optional link whose row goes with
 * the other one, e.g. a reply's parent comment (null: a top comment).
 */
export function ref(name: string, target: () => AnySQLiteColumn, onDelete: OnDelete, opts: { notNull?: boolean } = {}) {
  const base = text(name).references(target, { onDelete })
  const col = (opts.notNull ?? onDelete === 'cascade') ? base.notNull() : base
  FOREIGN_KEY_BUILDERS.add(col)
  return col
}

/** The Trash flag (TableOptions.trash): false = a normal row, true = in the Trash */
export const archived = (name = 'archived') => integer(name, { mode: 'boolean' }).notNull().default(false)

export const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())

export const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdate(() => new Date())

// ── Index planning (pure, unit-tested) ────────────────────────────────────────

const uniq = (cols: string[]) => cols.filter((c, i) => cols.indexOf(c) === i)
const startsWith = (long: string[], short: string[]) => short.every((c, i) => long[i] === c)

/**
 * The indexes a table needs, from its options:
 * - each list → (owner, ...filters, sort, id): equality columns first, then the sort column, then
 *   `id` as the cursor's tie-break — so D1 reads only the rows it returns. A list with
 *   `ownerFromFilter` → (filter, sort, id), which also serves that foreign key
 * - each foreign key → its own index, unless another index already starts with it (needed so
 *   cascades / "set null" on the other table don't scan this one)
 * - `unique` groups → unique indexes
 * - an index that is the start of another is dropped (the longer one serves both), and so is one
 *   that starts with a unique index (its extra columns can never break a tie)
 */
export function planIndexes(options: TableOptions, foreignKeys: string[]): IndexPlan[] {
  const owner = options.owner && (options.listScope ?? 'owner') === 'owner' ? [options.owner] : []
  const trash = options.trash ? [options.trash] : []
  const plans: IndexPlan[] = []
  for (const list of options.lists) {
    // the Trash flag is an equality filter of every list: right after the owner (or the own-rows link)
    const equal = list.ownerFromFilter ? [...(list.filter ?? []), ...trash] : [...owner, ...trash, ...(list.filter ?? [])]
    const order = fixedOrder(list)
    // a mixed fixed order (some keys up, some down) is stored in those directions; a uniform one is
    // stored ascending and read backwards when needed, like any other list
    const mixed = order !== null && new Set(order.map((k) => k.dir)).size > 1
    const desc = mixed ? order.filter((k) => k.dir === 'desc').map((k) => k.key) : []
    const sortKeys = order ? order.map((k) => k.key) : [list.sort, 'id']
    plans.push({ columns: uniq([...equal, ...sortKeys]), unique: false, ...(desc.length ? { desc } : {}) })
  }
  for (const group of options.unique ?? []) plans.push({ columns: [...group], unique: true })
  for (const fk of foreignKeys) plans.push({ columns: [fk], unique: false })

  const kept: IndexPlan[] = []
  for (const plan of plans) {
    if (!plan.unique && plan.columns.length === 1 && plan.columns[0] === 'id') continue // the primary key
    const redundant =
      !plan.unique &&
      // an index stored in mixed directions serves only its own order: never dropped for another one
      // (but its leading ascending columns serve a shorter index, e.g. the owner's foreign key)
      !plan.desc &&
      plans.some(
        (other) =>
          other !== plan &&
          // a mixed index serves a shorter one only through its leading columns stored ascending
          (!other.desc || plan.columns.every((c) => !other.desc!.includes(c))) &&
          // a longer index starting with the same columns serves this one too
          ((startsWith(other.columns, plan.columns) &&
            (other.columns.length > plan.columns.length || (other.unique && other.columns.length === plan.columns.length))) ||
            // a UNIQUE index at the start of this one: later columns can never break a tie, so it serves it
            (other.unique && startsWith(plan.columns, other.columns))),
      )
    const duplicate = kept.some((k) => k.unique === plan.unique && k.columns.join() === plan.columns.join() && (k.desc ?? []).join() === (plan.desc ?? []).join())
    if (!redundant && !duplicate) kept.push(plan)
  }
  return kept
}

// ── table() ───────────────────────────────────────────────────────────────────

/**
 * A Drizzle SQLite table whose indexes come from `options.lists` / `unique` / its foreign keys.
 * `npm run db:generate` turns them into CREATE INDEX statements like any hand-written index.
 */
export function table<TName extends string, TColumns extends Record<string, SQLiteColumnBuilderBase>>(
  name: TName,
  columns: TColumns,
  options: TableOptions<Extract<keyof TColumns, string>>,
) {
  const keys = Object.keys(columns)
  const check = (key: string, where: string) => {
    if (!keys.includes(key)) throw new Error(`table('${name}'): ${where} uses unknown column "${key}"`)
  }
  if (!keys.includes('id')) throw new Error(`table('${name}'): needs an "id" column (use id())`)
  if (options.owner) check(options.owner, 'owner')
  if (options.listScope === 'owner' && !options.owner) throw new Error(`table('${name}'): listScope 'owner' needs an owner column`)
  for (const list of options.lists) {
    check(list.sort, 'lists.sort')
    for (const f of list.filter ?? []) {
      check(f, 'lists.filter')
      // nobody may choose whose rows to list: the owner condition always comes from the session
      if (f === options.owner) throw new Error(`table('${name}'): the owner column can't be a filter`)
    }
    if (list.ownerFromFilter) {
      const fk = list.filter?.[0]
      if (!options.owner || (options.listScope ?? 'owner') !== 'owner' || list.filter?.length !== 1 || !FOREIGN_KEY_BUILDERS.has(columns[fk!]!)) {
        throw new Error(`table('${name}'): ownerFromFilter needs an owner table and exactly one filter that is a ref() column`)
      }
    }
  }
  for (const group of options.unique ?? []) for (const c of group) check(c, 'unique')
  if (options.trash) {
    check(options.trash, 'trash')
    if (options.trash === options.owner) throw new Error(`table('${name}'): the owner column can't be the trash column`)
    for (const list of options.lists) {
      if (list.filter?.includes(options.trash)) throw new Error(`table('${name}'): "${options.trash}" is the trash column: every list filters by it already`)
      if (list.ownerFromFilter) throw new Error(`table('${name}'): ownerFromFilter can't be combined with trash`)
    }
  }
  for (const list of options.lists) {
    if (list.then && !list.dir) throw new Error(`table('${name}'): a list with "then" needs a fixed "dir"`)
    for (const k of list.then ?? []) {
      check(k.key, 'lists.then')
      if (k.key === 'id' || k.key === list.sort || k.key === options.owner || list.filter?.includes(k.key) || k.key === options.trash)
        throw new Error(`table('${name}'): "${k.key}" can't be a "then" key of this list`)
    }
    if (new Set((list.then ?? []).map((k) => k.key)).size !== (list.then ?? []).length) throw new Error(`table('${name}'): a "then" key is listed twice`)
  }

  const foreignKeys = keys.filter((k) => FOREIGN_KEY_BUILDERS.has(columns[k]!))
  const plans = planIndexes(options, foreignKeys)

  const t = sqliteTable(name, columns, (cols) =>
    plans.map((plan) => {
      const built = plan.columns.map((k) => (cols as Record<string, AnySQLiteColumn>)[k]!)
      const idxName = `${name}_${built.map((c) => c.name).join('_')}${plan.desc ? '_mixed' : ''}_${plan.unique ? 'unique' : 'idx'}`
      // columns of a mixed fixed order are stored in their list's direction (lib/crud/pagination.ts reads them so)
      const on = plan.columns.map((k, i) => (plan.desc?.includes(k) ? sql`${built[i]!} desc` : built[i]!))
      return (plan.unique ? uniqueIndex(idxName) : index(idxName)).on(on[0]!, ...on.slice(1)) as SQLiteTableExtraConfigValue
    }).concat(options.extra?.(cols as unknown as Record<Extract<keyof TColumns, string>, AnySQLiteColumn>) ?? []),
  )
  const built = getTableColumns(t) as Record<string, AnySQLiteColumn>
  for (const list of options.lists) {
    // cursor pagination compares values: a sort column with empty (NULL) values would skip rows
    if (!built[list.sort]!.notNull) throw new Error(`table('${name}'): sort column "${list.sort}" must be NOT NULL`)
    for (const k of list.then ?? []) if (!built[k.key]!.notNull) throw new Error(`table('${name}'): sort column "${k.key}" must be NOT NULL`)
  }
  if (options.trash) {
    const col = built[options.trash]!
    if (col.columnType !== 'SQLiteBoolean' || !col.notNull) throw new Error(`table('${name}'): trash column "${options.trash}" must be a NOT NULL boolean (archived())`)
  }
  TABLE_INFO.set(t, { name, options, foreignKeys, indexes: plans })
  CRUD_TABLE_NAMES.add(name)
  return t
}

/**
 * A many-to-many junction table: two cascade foreign keys, a composite primary key (no duplicate
 * links) and a reverse index on the second column (so "which rows have this tag" is indexed too).
 */
export function junction<
  TName extends string,
  A extends string,
  B extends string,
  ColA extends string,
  ColB extends string,
>(name: TName, from: [key: A, column: ColA, target: () => AnySQLiteColumn], to: [key: B, column: ColB, target: () => AnySQLiteColumn]) {
  const columns = {
    [from[0]]: text(from[1])
      .notNull()
      .references(from[2], { onDelete: 'cascade' }),
    [to[0]]: text(to[1])
      .notNull()
      .references(to[2], { onDelete: 'cascade' }),
  } as { [K in A]: ReturnType<typeof textNotNull> } & { [K in B]: ReturnType<typeof textNotNull> }
  const t = sqliteTable(name, columns, (cols) => {
    const c = cols as Record<string, AnySQLiteColumn>
    return [primaryKey({ columns: [c[from[0]]!, c[to[0]]!] }), index(`${name}_${to[1]}_idx`).on(c[to[0]]!)]
  })
  TABLE_INFO.set(t, {
    name,
    options: { lists: [] },
    foreignKeys: [from[0], to[0]],
    indexes: [
      { columns: [from[0], to[0]], unique: true },
      { columns: [to[0]], unique: false },
    ],
  })
  CRUD_TABLE_NAMES.add(name)
  return t
}
const textNotNull = () => text('x').notNull()

// ── rights() ──────────────────────────────────────────────────────────────────

/**
 * The table of who else may read or edit rows of `access: 'shared'` resources (docs/crud.md,
 * Sharing): one row per person and shared row. `resource` is the resource's name, `rowId` the row's
 * id (no foreign key can point at several tables: the CRUD system deletes a row's rights with it).
 * The row's owner has no right here. Indexes: unique (resource, rowId, userId) — every access check —
 * and (userId, createdAt, id) — "shared with me", newest first.
 */
export function rights<TName extends string>(name: TName) {
  return table(
    name,
    {
      id: id(),
      resource: text('resource').notNull(),
      rowId: text('row_id').notNull(),
      /** the person the right is for; deleted with their account */
      userId: ownerId(),
      role: text('role', { enum: ['reader', 'editor'] }).notNull(),
      /** who gave it; kept (null) when their account is deleted */
      grantedBy: ref('granted_by', () => user.id, 'set null'),
      createdAt: createdAt(),
    },
    { owner: 'userId', lists: [{ sort: 'createdAt' }], unique: [['resource', 'rowId', 'userId']] },
  )
}
export type RightsTable = ReturnType<typeof rights>
export type Role = 'reader' | 'editor'

/** What table()/junction() recorded about a table (lists, owner, indexes) */
export function tableInfo(t: object): TableInfo {
  const info = TABLE_INFO.get(t)
  if (!info) throw new Error('This table was not created with table() or junction() from lib/crud/table')
  return info
}

/** Column objects of a table by key */
export const columnsOf = (t: AnyTable) => getTableColumns(t) as Record<string, AnySQLiteColumn>
