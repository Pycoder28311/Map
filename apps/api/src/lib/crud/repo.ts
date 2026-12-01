// The 5 shared functions. Order inside each one is fixed:
// access → (validated input) → before hook → protected fields → query with the owner condition
// → after hook → serialize. Hooks can't skip or reorder the built-in steps.
import { and, eq, inArray } from 'drizzle-orm'
import { assertCanRead, assertCanWrite, changeableRows, visibleRows } from './access'
import { checkRelations, type AnyResource, type CrudCtx } from './define'
import { conflict, constraintError, notFound } from './errors'
import { afterCursor, afterKeys, orderFor, orderForKeys, toPage, toPageKeys, type Page } from './pagination'
import { parseInclude, parseListQuery } from './query'
import { checkBelongsTo, checkLinks, hidden, includeExtras, listSelection, loadIncludes, output, selection, type Extras } from './relations'
import { columnsOf } from './table'

type Row = Record<string, unknown>

const ID_MAX = 64
const checkId = (id: string) => {
  if (!id || id.length > ID_MAX) throw notFound()
}

/** Runs a write; database constraint errors become clean 400/409 answers (no SQL in responses) */
async function guarded<T>(op: 'create' | 'update' | 'remove', fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    throw constraintError(err, op) ?? err
  }
}

/** Splits validated input into table columns and many-to-many link lists. Anything else is dropped */
function splitInput(res: AnyResource, input: Row) {
  const values: Row = {}
  const links = new Map<string, unknown>()
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue
    if (res.meta.linkInputs.has(key)) links.set(key, value)
    else if (res.meta.writableKeys.has(key)) values[key] = value
    // id, owner and unknown keys (e.g. added by a hook) are never written
  }
  return { values, links }
}

const same = (a: unknown, b: unknown) => {
  // hidden columns come back as stored values (dates as ms, booleans as 0/1): compare like that
  const norm = (v: unknown) =>
    v instanceof Date ? v.getTime() : typeof v === 'boolean' ? (v ? 1 : 0) : v !== null && typeof v === 'object' ? JSON.stringify(v) : v
  return norm(a) === norm(b)
}

// ── list ──────────────────────────────────────────────────────────────────────

/** A page of rows the user can see: ?limit= (≤ max) &cursor= &sort= &<filters> &include= */
export async function list(res: AnyResource, ctx: CrudCtx, query: Record<string, string>, forced?: Record<string, string>): Promise<Page<unknown>> {
  checkRelations(res)
  assertCanRead(res, ctx.user)
  const q = parseListQuery(res, query, forced)
  const extras: Extras = { ...includeExtras(res, q.include) }
  // the value of every sort key is read with the row (hidden when the resource doesn't return it): the cursor needs it
  const sortProp = (key: string, column: unknown, i: number) => {
    if (res.meta.listKeys.includes(key)) return key
    extras[`__sort${i}`] = hidden(column as never, `__sort${i}`)
    return `__sort${i}`
  }
  const props = q.order ? q.order.keys.map((k, i) => sortProp(k.key, k.column, i)) : [sortProp(q.list.sort, q.sortColumn, 0)]
  const after = q.order ? afterKeys(q.order.keys, q.order.cursor) : afterCursor(q.sortColumn, res.meta.idColumn, q.dir, q.cursor)
  const orderBy = q.order ? orderForKeys(q.order.keys) : orderFor(q.sortColumn, res.meta.idColumn, q.dir)

  const rows = (await ctx.db
    .select(listSelection(res, extras))
    .from(res.table)
    .where(and(visibleRows(res, ctx.user, { ownerByFilter: q.list.ownerFromFilter }), ...q.filters, after))
    .orderBy(...orderBy)
    .limit(q.limit + 1)) as Row[]

  const page = q.order ? toPageKeys(rows, q.limit, props) : toPage(rows, q.limit, props[0]!)
  const included = await loadIncludes(res, ctx, page.items, q.include)
  return { items: page.items.map((r, i) => output(res, r, ctx, included[i], res.meta.listKeys)), nextCursor: page.nextCursor }
}

// ── get ───────────────────────────────────────────────────────────────────────

/** One row the user can see, or 404 (also when it exists but isn't theirs) */
export async function get(res: AnyResource, ctx: CrudCtx, id: string, includeRaw?: string): Promise<unknown> {
  checkRelations(res)
  assertCanRead(res, ctx.user)
  checkId(id)
  const include = parseInclude(res, includeRaw)
  const row = (
    (await ctx.db
      .select(selection(res, includeExtras(res, include)))
      .from(res.table)
      .where(and(eq(res.meta.idColumn, id), visibleRows(res, ctx.user)))
      .limit(1)) as Row[]
  )[0]
  if (!row) throw notFound()
  const [included] = await loadIncludes(res, ctx, [row], include)
  return output(res, row, ctx, included)
}

// ── create ────────────────────────────────────────────────────────────────────

export async function create(res: AnyResource, ctx: CrudCtx, input: Row): Promise<unknown> {
  checkRelations(res)
  assertCanWrite(res, ctx.user)
  const user = ctx.user!
  const adjusted = res.hooks?.beforeCreate ? ((await res.hooks.beforeCreate(ctx, input as never)) as Row) : input
  const { values, links } = splitInput(res, adjusted)

  // links: every id must exist AND be linkable by this user
  for (const [key, { rel }] of res.meta.linkColumns) await checkBelongsTo(ctx, key, rel, values[key])
  const linkIds = new Map<string, string[]>()
  for (const [input, value] of links) linkIds.set(input, await checkLinks(ctx, input, res.meta.linkInputs.get(input)!.rel, value))

  // protected fields, set last: whatever the client or a hook sent, these come from the server
  const id = crypto.randomUUID()
  const row = { ...values, id, ...(res.meta.ownerKey ? { [res.meta.ownerKey]: user.id } : {}) }

  const insert = ctx.db.insert(res.table).values(row).returning(selection(res))
  const junctionInserts = [...linkIds].flatMap(([input, ids]) => {
    const rel = res.meta.linkInputs.get(input)!.rel
    return ids.length ? [ctx.db.insert(rel.through).values(ids.map((to) => ({ [key(rel.through, rel.from)]: id, [key(rel.through, rel.to)]: to })))] : []
  })
  const created = await guarded('create', async () => {
    // one batch = one transaction: the row and its links are saved together or not at all
    const results = junctionInserts.length ? await ctx.db.batch([insert, ...junctionInserts] as never) : [await insert]
    return ((results as unknown[])[0] as Row[])[0]!
  })
  if (res.hooks?.afterCreate) await res.hooks.afterCreate(ctx, created as never)
  return output(res, created, ctx)
}

/** The column key of a column inside its table */
function key(table: AnyResource['table'], col: unknown) {
  const cols = columnsOf(table)
  return Object.keys(cols).find((k) => cols[k] === col)!
}

// ── update ────────────────────────────────────────────────────────────────────

export async function update(res: AnyResource, ctx: CrudCtx, id: string, input: Row): Promise<unknown> {
  checkRelations(res)
  assertCanWrite(res, ctx.user)
  checkId(id)
  const user = ctx.user!
  const where = and(eq(res.meta.idColumn, id), changeableRows(res, user))

  // 1 read: the row, only if this user may change it (otherwise 404, not "forbidden")
  const version = res.meta.version
  const extras = { ...allExtras(res), ...(version ? { __version: hidden(version.column, '__version') } : {}) }
  const current = ((await ctx.db.select(selection(res, extras)).from(res.table).where(where).limit(1)) as Row[])[0]
  if (!current) throw notFound()

  // versioned: the client edited an older version than the row has → nothing is written
  const currentVersion = version ? Number(current.__version) : null
  if (version && input.baseVersion !== undefined && input.baseVersion !== currentVersion) {
    throw conflict('Someone else saved a newer version. Reload it, then make your change again.')
  }

  const adjusted = res.hooks?.beforeUpdate ? ((await res.hooks.beforeUpdate(ctx, current as never, input as never)) as Row) : input
  const { values, links } = splitInput(res, adjusted)

  // only what really changes is written; nothing changed → no write at all
  const changes: Row = {}
  for (const [k, v] of Object.entries(values)) if (!same(v, current[`__col_${k}`] ?? current[k])) changes[k] = v
  for (const [k, { rel }] of res.meta.linkColumns) if (k in changes) await checkBelongsTo(ctx, k, rel, changes[k])

  const linkWrites: unknown[] = []
  for (const [input, value] of links) {
    const rel = res.meta.linkInputs.get(input)!.rel
    const wanted = new Set(await checkLinks(ctx, input, rel, value))
    const existing = (await ctx.db.select({ to: rel.to }).from(rel.through).where(eq(rel.from, id))) as { to: string }[]
    const have = new Set(existing.map((e) => e.to))
    const added = [...wanted].filter((t) => !have.has(t))
    const removed = [...have].filter((t) => !wanted.has(t))
    if (removed.length) linkWrites.push(ctx.db.delete(rel.through).where(and(eq(rel.from, id), inArray(rel.to, removed))))
    if (added.length)
      linkWrites.push(ctx.db.insert(rel.through).values(added.map((to) => ({ [key(rel.through, rel.from)]: id, [key(rel.through, rel.to)]: to }))))
  }

  if (Object.keys(changes).length === 0 && linkWrites.length === 0) return output(res, current, ctx)

  // versioned: a change of the content makes a new version, written only over the version just read
  // (if someone saved in between, nothing matches: 409 below)
  const newVersion = version !== null && Object.keys(changes).some((k) => version.fields.has(k))
  if (newVersion) {
    changes[version.key] = currentVersion! + 1
    if (version.editedBy) changes[version.editedBy] = user.id
  }
  const writeWhere = newVersion ? and(where, eq(version!.column, currentVersion!)) : where

  const updated = await guarded('update', async () => {
    const rowWrite = Object.keys(changes).length ? [ctx.db.update(res.table).set(changes).where(writeWhere).returning(selection(res))] : []
    const all = [...rowWrite, ...linkWrites]
    const results = all.length > 1 ? await ctx.db.batch(all as never) : [await (all[0] as Promise<unknown>)]
    return rowWrite.length ? ((results as unknown[])[0] as Row[])[0] : current
  })
  if (!updated) throw newVersion ? conflict('Someone else saved a newer version. Reload it, then make your change again.') : notFound()
  if (res.hooks?.afterUpdate) await res.hooks.afterUpdate(ctx, updated as never, current as never)
  return output(res, updated, ctx)
}

/** Every writable column, hidden, so "did it change?" can be decided without returning it */
function allExtras(res: AnyResource): Extras {
  const extras: Extras = {}
  for (const k of res.meta.writableKeys) if (!(k in res.columns)) extras[`__col_${k}`] = hidden(res.meta.allColumns[k]!, `__col_${k}`)
  return extras
}

// ── remove ────────────────────────────────────────────────────────────────────

export async function remove(res: AnyResource, ctx: CrudCtx, id: string): Promise<void> {
  checkRelations(res)
  assertCanWrite(res, ctx.user)
  checkId(id)
  const where = and(eq(res.meta.idColumn, id), changeableRows(res, ctx.user!))
  const hooks = res.hooks

  if (hooks?.beforeRemove) {
    const row = ((await ctx.db.select(selection(res)).from(res.table).where(where).limit(1)) as Row[])[0]
    if (!row) throw notFound()
    await hooks.beforeRemove(ctx, row as never)
  }
  // links in junction tables and "cascade" children go with it (database rules, same statement)
  const deleted = await guarded('remove', async () =>
    ((await ctx.db.delete(res.table).where(where).returning(selection(res))) as Row[])[0],
  )
  if (!deleted) throw notFound()
  if (hooks?.afterRemove) await hooks.afterRemove(ctx, deleted as never)
}
