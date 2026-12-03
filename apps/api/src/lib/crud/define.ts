// defineResource(): the ONE config a table fills in. Everything else (routes, queries, security)
// is shared code that reads this config.
import { cacheOf, site } from '@backendformat/shared'
import type { SQL } from 'drizzle-orm'
import type { MiddlewareHandler } from 'hono'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import type { z } from 'zod'
import type { Bindings } from '../../bindings'
import type { AppEnv } from '../../middleware/auth'
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './pagination'
import { columnsOf, tableInfo, type AnyTable, type ListSpec, type RightsTable, type TableInfo } from './table'

/**
 * Who may read and write a resource:
 * - owner:        signed in; each user sees and changes only their own rows
 * - shared:       like owner, and each row may also be opened by the people it is shared with
 *                 (reader / editor, a rights() table) or by anyone signed in when it is public
 *                 (`shared.visibility`); editors change it too. Lists, create and remove stay the owner's
 * - public-read:  everyone reads; only admins write
 * - public-owner: everyone reads; signed-in users create; owners change their own rows (admins any)
 * - admin:        only admins read and write
 */
export type Access = 'owner' | 'shared' | 'public-read' | 'public-owner' | 'admin'

/** What the caller may do with one row of a shared resource (its owner, or the role a right gives) */
export type RowAccess = 'owner' | 'editor' | 'reader'

/** Which rows of the OTHER table a user may link to: their own, any, or only admins may link */
export type Linkable = 'owner' | 'public' | 'admin'

/** The routes a resource can have. Each resource lists the ones it uses (`operations`) */
export type Operation = 'list' | 'get' | 'create' | 'update' | 'remove'
export const OPERATIONS: readonly Operation[] = ['list', 'get', 'create', 'update', 'remove']

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CrudDb = DrizzleD1Database<any>

export type CrudUser = { id: string; role?: string | null }

/** What hooks and serialize receive: the database, the bindings and who is asking (null = anonymous) */
export type CrudCtx = {
  db: CrudDb
  env: Bindings
  user: CrudUser | null
  /** Runs work after the response (emails, cleanup): failures never break the request */
  waitUntil: (promise: Promise<unknown>) => void
}

type Awaitable<T> = T | Promise<T>
type ColValue<C> = C extends { _: { data: infer D; notNull: infer N } } ? (N extends true ? D : D | null) : never
/** A row as selected through `columns` */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RowOf<Cols> = 0 extends 1 & Cols ? any : { [K in keyof Cols]: ColValue<Cols[K]> }

// ── Relations ─────────────────────────────────────────────────────────────────

/** This table has a foreign key to the other one (e.g. note.projectId → project) */
export type BelongsTo = { kind: 'belongsTo'; target: () => AnyResource; column: AnySQLiteColumn; linkable: Linkable }
/** The other table has a UNIQUE foreign key to this one (e.g. note_settings.noteId → note) */
export type HasOne = { kind: 'hasOne'; target: () => AnyResource; column: AnySQLiteColumn }
/** The other table has a foreign key to this one (e.g. note.projectId → project): many rows */
export type HasMany = { kind: 'hasMany'; target: () => AnyResource; column: AnySQLiteColumn; limit: number }
/** Linked through a junction table (e.g. note ↔ tag through note_tag) */
export type ManyToMany = {
  kind: 'manyToMany'
  target: () => AnyResource
  through: AnyTable
  from: AnySQLiteColumn
  to: AnySQLiteColumn
  /** Field of the create/update body with the list of ids, e.g. "tagIds" */
  input: string
  /** At most this many links per row */
  max: number
  linkable: Linkable
  /** At most this many included per row in ?include= */
  limit: number
}
export type Relation = BelongsTo | HasOne | HasMany | ManyToMany

// The target is a function so resources can point at each other in any order
export const belongsTo = (target: () => AnyResource, o: { column: AnySQLiteColumn; linkable: Linkable }): BelongsTo => ({
  kind: 'belongsTo',
  target,
  ...o,
})
export const hasOne = (target: () => AnyResource, o: { column: AnySQLiteColumn }): HasOne => ({ kind: 'hasOne', target, ...o })
export const hasMany = (target: () => AnyResource, o: { column: AnySQLiteColumn; limit?: number }): HasMany => ({
  kind: 'hasMany',
  target,
  column: o.column,
  limit: o.limit ?? 20,
})
export const manyToMany = (
  target: () => AnyResource,
  o: { through: AnyTable; from: AnySQLiteColumn; to: AnySQLiteColumn; input: string; max?: number; linkable: Linkable; limit?: number },
): ManyToMany => ({ kind: 'manyToMany', target, ...o, max: o.max ?? 20, limit: o.limit ?? o.max ?? 20 })

// ── Hooks ─────────────────────────────────────────────────────────────────────

/**
 * Per-table checks and side effects. They receive VALIDATED input and rows already checked for
 * ownership; they can refuse (throw) or adjust input, but can't skip the built-in checks: id and
 * owner are set again after them.
 */
export type Hooks<Row, CreateIn, UpdateIn> = {
  beforeCreate?: (ctx: CrudCtx, input: CreateIn) => Awaitable<CreateIn>
  afterCreate?: (ctx: CrudCtx, row: Row) => Awaitable<void>
  beforeUpdate?: (ctx: CrudCtx, row: Row, input: UpdateIn) => Awaitable<UpdateIn>
  afterUpdate?: (ctx: CrudCtx, row: Row, before: Row) => Awaitable<void>
  /** The remove hooks get the whole stored row: also the columns `columns` leaves out (e.g. a file's key) */
  beforeRemove?: (ctx: CrudCtx, row: Row & Record<string, unknown>) => Awaitable<void>
  afterRemove?: (ctx: CrudCtx, row: Row & Record<string, unknown>) => Awaitable<void>
}

type AnyObject = z.ZodObject<z.ZodRawShape>

export type ResourceConfig<
  T extends AnyTable,
  C extends AnyObject,
  U extends AnyObject,
  Cols extends Record<string, AnySQLiteColumn>,
  Rels extends Record<string, Relation>,
  Out,
  Ops extends readonly Operation[] = readonly Operation[],
> = {
  /** Used in error messages and logs, e.g. "notes" */
  name: string
  table: T
  /** Required, no default: a new table can't be public by mistake */
  access: Access
  /**
   * Required: the ONLY routes this table has (list, get, create, update, remove). The others don't
   * exist: they answer 404 like any unknown path, and apps/web gets no hook for them.
   */
  operations: Ops
  /** zod .strict() objects: the ONLY fields a client may send */
  create: C
  update: U
  /** Exactly what the API returns. A column not listed here is never sent */
  columns: Cols
  /**
   * Lists return only these of `columns` (default: all of them): leave out what is heavy and only
   * needed when one row is opened (a long text, a big JSON). Also for children included as a list
   * (hasMany, manyToMany). `get`, `create`, `update` and single included rows return every column.
   * Must include `id`. Typed as the full row: a list's rows simply don't have the other fields.
   */
  listColumns?: readonly (keyof Cols & string)[]
  /**
   * Save conflicts between people editing the same row (shared rows, several devices). `column`: an
   * integer column (default 0) raised by 1 by every update that changes one of `fields` (the row's
   * content: not e.g. its position or pin). The write happens only if the version is still the one
   * just read. An update body may send `baseVersion` (the version the client edited): when the row
   * has a newer one, 409 CONFLICT and nothing is written. Put `baseVersion: z.number().int().min(0)`
   * in the update schema. `editedBy`: a text column set to the saver's user id with each new version.
   * Neither column is ever written by clients.
   */
  versioned?: { column: string; fields: readonly string[]; editedBy?: string }
  /**
   * Columns only the server writes, through a hook (beforeCreate / beforeUpdate returning them):
   * e.g. a preview made from the text, a position chosen for a new row. Never in the create/update
   * schemas, so a client sending one is refused (400) like any unknown field. Anything else a hook
   * adds is still dropped.
   */
  serverFields?: readonly string[]
  /**
   * Rows of other tables deleted in the SAME batch as a removed row, before it: rows that point at it
   * without a foreign key (one column can't point at several tables), e.g. the invitations to it.
   * `owned` is the condition "the caller owns the row": put it in each statement's WHERE, so nothing
   * is deleted when the remove is refused.
   */
  removeWith?: (ctx: CrudCtx, id: string, owned: SQL) => unknown[]
  /**
   * access 'shared' only: how rows are shared (docs/crud.md, Sharing).
   * - rights:       the rights() table (one for every shared resource of the site)
   * - visibility:   a text column: 'public' rows are readable by anyone signed in ('private' = default)
   * - ownerFields:  columns only the owner writes (an editor sending one: 403) and sees (left out of
   *                 the others' answers): their own place for the row (pin, position, folder), its Trash
   *                 flag, its visibility
   * - editorFields: columns left out of readers' answers
   */
  shared?: { rights: RightsTable; visibility?: string; ownerFields?: readonly string[]; editorFields?: readonly string[] }
  relations?: Rels
  /** Relations allowed in ?include= */
  includable?: readonly (keyof Rels & string)[]
  /** Hono middleware for every operation (`all`) or one of them */
  middleware?: Partial<Record<Operation | 'all', MiddlewareHandler<AppEnv>[]>>
  hooks?: Hooks<RowOf<Cols>, z.infer<C>, z.infer<U>>
  /** The ONE function shaping every output: list, get, create, update and as an included relation */
  serialize?: (row: RowOf<Cols> & Record<string, unknown>, ctx: CrudCtx) => Out
  pageSize?: { default?: number; max?: number }
  /**
   * Cloudflare's cache (Cache API) for this table — ONLY for public tables that are read a lot and
   * change rarely. One copy serves every visitor; changes purge it (see lib/crud/cache.ts).
   * Set it in packages/shared/src/caching.ts (tableCache: 'edge'), which the website reads too.
   * Here only to override that file: `true` = site.cache.edgeSeconds, or { maxAge, browserMaxAge }.
   */
  cache?: true | CacheOptions
}

export type CacheOptions = {
  /** Seconds a copy lives at Cloudflare (1–86400). Also the longest a missed purge can show old data */
  maxAge: number
  /** Seconds a copy may live in the visitor's browser (default 0: always asks Cloudflare) */
  browserMaxAge?: number
}

export type Resource<
  T extends AnyTable = AnyTable,
  C extends AnyObject = AnyObject,
  U extends AnyObject = AnyObject,
  Cols extends Record<string, AnySQLiteColumn> = Record<string, AnySQLiteColumn>,
  Rels extends Record<string, Relation> = Record<string, Relation>,
  Out = unknown,
  Ops extends readonly Operation[] = readonly Operation[],
> = Omit<ResourceConfig<T, C, U, Cols, Rels, Out, Ops>, 'cache'> & {
  /** The cache settings, resolved (`true` → site.cache.edgeSeconds) */
  cache?: CacheOptions
  /** Resolved facts about the table, checked once */
  meta: ResourceMeta
}
/** Any defined resource (the shared code works on all of them; per-table types stay with each resource) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyResource = Resource<AnyTable, any, any, any, any, any, any>

/** The operations of a resource, as a union: 'list' | 'create' | … */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OpsOf<R> = R extends Resource<any, any, any, any, any, any, infer O> ? O[number] : never

export type ResourceMeta = {
  info: TableInfo
  allColumns: Record<string, AnySQLiteColumn>
  idColumn: AnySQLiteColumn
  ownerKey: string | null
  ownerColumn: AnySQLiteColumn | null
  lists: readonly ListSpec[]
  /** Table columns a client may write (from the create/update schemas) */
  writableKeys: Set<string>
  /** Table columns only hooks write (serverFields) */
  serverKeys: Set<string>
  /** many-to-many inputs by body field */
  linkInputs: Map<string, { name: string; rel: ManyToMany }>
  /** belongs-to relations by the column key they use */
  linkColumns: Map<string, { name: string; rel: BelongsTo }>
  defaultPageSize: number
  maxPageSize: number
  /** The keys of `columns` a list returns (listColumns, or every one) */
  listKeys: string[]
  /** versioned, resolved: its columns and the content fields */
  version: { column: AnySQLiteColumn; key: string; fields: Set<string>; editedBy: string | null } | null
  /** shared, resolved */
  shared: {
    rights: RightsTable
    visibility: AnySQLiteColumn | null
    ownerFields: Set<string>
    editorFields: Set<string>
  } | null
}

const keyOf = (cols: Record<string, AnySQLiteColumn>, col: AnySQLiteColumn) => Object.keys(cols).find((k) => cols[k] === col)

/**
 * Checks the config when the Worker starts, so a wrong setup fails at once instead of quietly
 * exposing data. Relations are checked on first use (their targets may be defined later).
 */
export function defineResource<
  T extends AnyTable,
  C extends AnyObject,
  U extends AnyObject,
  Cols extends Record<string, AnySQLiteColumn>,
  Rels extends Record<string, Relation> = Record<never, Relation>,
  Out = RowOf<Cols>,
  const Ops extends readonly Operation[] = readonly Operation[],
>(config: ResourceConfig<T, C, U, Cols, Rels, Out, Ops>): Resource<T, C, U, Cols, Rels, Out, Ops> {
  const fail = (msg: string): never => {
    throw new Error(`defineResource('${config.name}'): ${msg}`)
  }
  const ACCESS: Access[] = ['owner', 'shared', 'public-read', 'public-owner', 'admin']
  if (!ACCESS.includes(config.access)) fail(`unknown access "${String(config.access)}"`)

  // operations: required, at least one, known names, no repeats
  const ops = config.operations as readonly string[] | undefined
  if (!Array.isArray(ops) || ops.length === 0) fail(`operations is required: the routes this table has (${OPERATIONS.join(', ')})`)
  for (const op of ops!) if (!OPERATIONS.includes(op as Operation)) fail(`unknown operation "${op}"`)
  if (new Set(ops).size !== ops!.length) fail('operations lists an operation twice')
  const has = (op: Operation) => ops!.includes(op)
  // config for a route that doesn't exist is a mistake (it would never run)
  for (const key of Object.keys(config.middleware ?? {})) {
    if (key !== 'all' && !has(key as Operation)) fail(`middleware.${key}: "${key}" is not in operations`)
  }
  const HOOK_OPS: Record<string, Operation> = {
    beforeCreate: 'create',
    afterCreate: 'create',
    beforeUpdate: 'update',
    afterUpdate: 'update',
    beforeRemove: 'remove',
    afterRemove: 'remove',
  }
  for (const key of Object.keys(config.hooks ?? {})) {
    if (HOOK_OPS[key] && !has(HOOK_OPS[key])) fail(`hooks.${key}: "${HOOK_OPS[key]}" is not in operations`)
  }
  if (config.removeWith && !has('remove')) fail('removeWith: "remove" is not in operations')

  const info = tableInfo(config.table)
  const allColumns = columnsOf(config.table)
  const ownerKey = info.options.owner ?? null
  const scope = info.options.listScope ?? (ownerKey ? 'owner' : 'all')

  if ((config.access === 'owner' || config.access === 'shared' || config.access === 'public-owner') && !ownerKey)
    fail(`access "${config.access}" needs table owner (ownerId())`)
  if ((config.access === 'owner' || config.access === 'shared') && scope !== 'owner')
    fail(`access "${config.access}" lists one user's rows: the table needs listScope 'owner'`)
  if (config.access === 'shared' && !config.shared) fail('access "shared" needs `shared: { rights }`')
  if (config.shared && config.access !== 'shared') fail('`shared` is only for access "shared"')
  if (config.access !== 'owner' && config.access !== 'shared' && scope === 'owner' && ownerKey)
    fail(`access "${config.access}" lists everyone's rows: set listScope: 'all' on the table so its indexes match`)

  for (const [key, col] of Object.entries(config.columns)) {
    if (allColumns[key] !== col) fail(`columns.${key} is not the table's "${key}" column`)
  }
  if (!config.columns.id) fail('columns must include id')
  if (config.listColumns) {
    for (const k of config.listColumns) if (!(k in config.columns)) fail(`listColumns: "${k}" is not one of columns`)
    if (!config.listColumns.includes('id' as never)) fail('listColumns must include id')
  }

  // Writable fields: every schema key is a table column or a many-to-many input; never id/owner
  const relations = (config.relations ?? {}) as Record<string, Relation>
  const linkInputs = new Map<string, { name: string; rel: ManyToMany }>()
  const linkColumns = new Map<string, { name: string; rel: BelongsTo }>()
  for (const [name, rel] of Object.entries(relations)) {
    if (rel.kind === 'manyToMany') linkInputs.set(rel.input, { name, rel })
    if (rel.kind === 'belongsTo') {
      const key = keyOf(allColumns, rel.column) ?? fail(`relations.${name}: column is not in this table`)
      linkColumns.set(key, { name, rel })
    }
  }
  const writableKeys = new Set<string>()
  const versioned = config.versioned
  for (const schema of [config.create, config.update]) {
    if ((schema.def.catchall as { _zod?: { def?: { type?: string } } } | undefined)?._zod?.def?.type !== 'never') fail('create/update schemas must be .strict() (unknown fields refused)')
    for (const key of Object.keys(schema.shape)) {
      if (key === 'id' || key === ownerKey) fail(`"${key}" can never be written by clients`)
      if (versioned && (key === versioned.column || key === versioned.editedBy)) fail(`"${key}" is set by the server (versioned): never by clients`)
      // the version the client edited, read by the update (never a column write)
      if (versioned && key === 'baseVersion' && schema === config.update) continue
      if (linkInputs.has(key)) continue
      if (!allColumns[key]) fail(`schema field "${key}" is not a column or a many-to-many input`)
      writableKeys.add(key)
    }
  }
  for (const name of config.includable ?? []) if (!relations[name]) fail(`includable "${name}" is not a relation`)
  const serverKeys = new Set<string>()
  for (const key of config.serverFields ?? []) {
    if (!allColumns[key]) fail(`serverFields: "${key}" is not a column`)
    if (key === 'id' || key === ownerKey) fail(`serverFields: "${key}" is always set by the CRUD system`)
    if (versioned && (key === versioned.column || key === versioned.editedBy)) fail(`serverFields: "${key}" is set by versioned`)
    if (writableKeys.has(key)) fail(`serverFields: "${key}" is in the create/update schemas (clients would write it)`)
    serverKeys.add(key)
  }
  if (versioned) {
    const col = allColumns[versioned.column] ?? fail(`versioned.column "${versioned.column}" is not a column`)
    if (col.columnType !== 'SQLiteInteger' || !col.notNull) fail(`versioned.column "${versioned.column}" must be a NOT NULL integer`)
    if (versioned.fields.length === 0) fail('versioned.fields: list the fields whose change makes a new version')
    for (const f of versioned.fields) if (!writableKeys.has(f)) fail(`versioned.fields: "${f}" is not a field clients write`)
    if (versioned.editedBy) {
      const by = allColumns[versioned.editedBy] ?? fail(`versioned.editedBy "${versioned.editedBy}" is not a column`)
      if (by.columnType !== 'SQLiteText') fail(`versioned.editedBy "${versioned.editedBy}" must be a text column`)
    }
    if (!(config.operations as readonly string[]).includes('update')) fail('versioned needs the "update" operation')
    // a lost race writes nothing; link writes run in the same batch and would still land
    if (linkInputs.size > 0) fail('versioned can\'t be combined with many-to-many inputs')
  }

  // packages/shared/src/caching.ts decides, unless this definition sets `cache` itself
  if (config.cache === undefined) {
    const edge = cacheOf(config.name).edge
    if (edge) config = { ...config, cache: edge }
  }
  if (config.cache) {
    // one cached copy is shown to EVERY visitor: only data everyone may see the same way
    if (config.access !== 'public-read' && config.access !== 'public-owner')
      fail(`cache is only for public tables (public-read / public-owner), not "${config.access}"`)
    const { maxAge, browserMaxAge = 0 } = config.cache === true ? { maxAge: site.cache.edgeSeconds } : config.cache
    if (!Number.isInteger(maxAge) || maxAge < 1 || maxAge > 86400) fail('cache.maxAge must be 1–86400 seconds')
    if (!Number.isInteger(browserMaxAge) || browserMaxAge < 0 || browserMaxAge > maxAge)
      fail('cache.browserMaxAge must be 0–maxAge seconds')
  }
  if (info.options.lists.length === 0) fail('the table declares no lists')
  // ownerFromFilter (lib/crud/table.ts) is only right when the filter links to the SAME user's rows
  for (const list of info.options.lists) {
    if (!list.ownerFromFilter) continue
    const col = allColumns[list.filter![0]!]
    const ownLink = Object.values((config.relations ?? {}) as Record<string, Relation>).some(
      (r) => r.kind === 'belongsTo' && r.column === col && r.linkable === 'owner',
    )
    if (config.access !== 'owner' || !ownLink)
      fail(`lists: ownerFromFilter on "${list.filter![0]}" needs access "owner" and a belongsTo relation on it with linkable "owner"`)
  }

  let shared: ResourceMeta['shared'] = null
  if (config.shared) {
    const { rights, visibility, ownerFields = [], editorFields = [] } = config.shared
    tableInfo(rights) // made with rights() (throws otherwise)
    const rc = columnsOf(rights)
    if (!rc.resource || !rc.rowId || !rc.userId || !rc.role) fail('shared.rights must be a table made with rights()')
    for (const k of [...ownerFields, ...editorFields]) {
      if (!allColumns[k]) fail(`shared: "${k}" is not a column`)
      if (k === 'id' || k === ownerKey) fail(`shared: "${k}" can't be an owner or editor field`)
    }
    let vis: AnySQLiteColumn | null = null
    if (visibility) {
      vis = allColumns[visibility] ?? fail(`shared.visibility "${visibility}" is not a column`)
      if (vis.columnType !== 'SQLiteText' || !vis.notNull) fail(`shared.visibility "${visibility}" must be a NOT NULL text column`)
      if (!ownerFields.includes(visibility)) fail(`shared.visibility "${visibility}" must also be one of ownerFields (only the owner decides who sees the row)`)
    }
    const trash = info.options.trash
    if (trash && !ownerFields.includes(trash)) fail(`shared: the trash column "${trash}" must be one of ownerFields`)
    shared = { rights, visibility: vis, ownerFields: new Set(ownerFields), editorFields: new Set(editorFields) }
  }

  const max = Math.min(config.pageSize?.max ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE)
  const meta: ResourceMeta = {
    info,
    allColumns,
    idColumn: allColumns.id!,
    ownerKey,
    ownerColumn: ownerKey ? allColumns[ownerKey]! : null,
    lists: info.options.lists,
    writableKeys,
    serverKeys,
    linkInputs,
    linkColumns,
    defaultPageSize: Math.min(config.pageSize?.default ?? DEFAULT_PAGE_SIZE, max),
    maxPageSize: max,
    listKeys: config.listColumns ? [...config.listColumns] : Object.keys(config.columns),
    version: versioned
      ? { column: allColumns[versioned.column]!, key: versioned.column, fields: new Set(versioned.fields), editedBy: versioned.editedBy ?? null }
      : null,
    shared,
  }
  const cache = config.cache === true ? { maxAge: site.cache.edgeSeconds, browserMaxAge: 0 } : config.cache
  return { ...config, cache, meta }
}

const checkedRelations = new WeakSet<object>()

/** Relation checks that need the target resource (run once, on first use) */
export function checkRelations(res: AnyResource) {
  if (checkedRelations.has(res)) return
  const fail = (msg: string): never => {
    throw new Error(`defineResource('${res.name}'): ${msg}`)
  }
  for (const [name, rel] of Object.entries((res.relations ?? {}) as Record<string, Relation>)) {
    const target = rel.target()
    if (rel.kind === 'belongsTo' || rel.kind === 'manyToMany') {
      if (rel.linkable === 'owner' && !target.meta.ownerColumn) fail(`relations.${name}: linkable "owner" needs ${target.name} to have an owner`)
      if (rel.linkable === 'public' && (target.access === 'owner' || target.access === 'shared' || target.access === 'admin'))
        fail(`relations.${name}: linkable "public" would let users link to private ${target.name} rows`)
    }
    if (rel.kind === 'hasMany' || rel.kind === 'hasOne') {
      const fk = keyOf(target.meta.allColumns, rel.column) ?? fail(`relations.${name}: column is not in ${target.name}`)
      if (rel.kind === 'hasMany' && !target.meta.lists.some((l) => (l.filter ?? []).length === 1 && l.filter![0] === fk))
        fail(`relations.${name}: ${target.name} needs a list { filter: ['${fk}'] } so its rows per ${res.name} are indexed`)
      if (rel.kind === 'hasOne' && !target.meta.info.indexes.some((i) => i.unique && i.columns.length === 1 && i.columns[0] === fk))
        fail(`relations.${name}: ${target.name}.${fk} must be unique (unique: [['${fk}']]) for a one-to-one relation`)
    }
  }
  checkedRelations.add(res)
}
