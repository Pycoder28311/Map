import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import { linkableRows, visibleRows } from './access'
import type { AnyResource, BelongsTo, CrudCtx, ManyToMany, Relation, RowAccess } from './define'
import { badRequest } from './errors'
import { orderFor, orderForKeys } from './pagination'
import { fixedOrder } from './table'

type Row = Record<string, unknown>

/** The select object for a resource: its returned columns + hidden extras the code needs */
export type Extras = Record<string, AnySQLiteColumn | SQL.Aliased>
export function selection(res: AnyResource, extra: Extras = {}) {
  return { ...res.columns, ...extra } as Extras
}

/** The select object of a LIST of `res` (its listColumns) + hidden extras */
export function listSelection(res: AnyResource, extra: Extras = {}) {
  const cols = res.columns as Record<string, AnySQLiteColumn>
  return { ...Object.fromEntries(res.meta.listKeys.map((k) => [k, cols[k]!])), ...extra } as Extras
}

/** A hidden helper column under its own name (never clashes with a returned column of the same name) */
export const hidden = (col: AnySQLiteColumn, alias: string) => sql<unknown>`${col}`.as(alias)

/**
 * Only the columns the resource returns (drops hidden extras), then its serialize(). `keys`: the
 * columns of this answer (a list's: res.meta.listKeys); default every column.
 * A shared resource's answer also says what the caller may do (`access`, default 'owner': lists,
 * creates and includes are the owner's rows) and leaves out the owner's fields for the others and
 * the editors' fields for readers.
 */
export function output(
  res: AnyResource,
  row: Row,
  ctx: CrudCtx,
  included: Row = {},
  keys: string[] = Object.keys(res.columns),
  access: RowAccess = 'owner',
): unknown {
  const shown: Row = {}
  const shared = res.meta.shared
  for (const key of keys) {
    if (shared && access !== 'owner' && shared.ownerFields.has(key)) continue
    if (shared && access === 'reader' && shared.editorFields.has(key)) continue
    shown[key] = row[key]
  }
  if (shared) shown.access = access
  const full = { ...shown, ...included }
  return res.serialize ? res.serialize(full as never, ctx) : full
}

const keyOf = (cols: Record<string, AnySQLiteColumn>, col: AnySQLiteColumn) => Object.keys(cols).find((k) => cols[k] === col)!

/** Several reads in ONE round trip to D1 (one batch); results in the same order */
async function readAll(ctx: CrudCtx, queries: unknown[]): Promise<Row[][]> {
  if (queries.length === 0) return []
  return (await ctx.db.batch(queries as never)) as unknown as Row[][]
}

/**
 * Loads `?include=` relations for rows of `res`, in one D1 round trip, and adds them to each row.
 * Every related table uses ITS OWN access rule and returned columns. No connection → null / [].
 */
export async function loadIncludes(res: AnyResource, ctx: CrudCtx, rows: Row[], names: string[]): Promise<Row[]> {
  const relations = (res.relations ?? {}) as Record<string, Relation>
  const result: Row[] = rows.map(() => ({}))
  if (rows.length === 0 || names.length === 0) return result

  const ids = rows.map((r) => String(r.id))
  const plans: { name: string; rel: Relation; target: AnyResource; queries: unknown[] }[] = []

  for (const name of names) {
    const rel = relations[name]!
    const target = rel.target()
    const visible = visibleRows(target, ctx.user)
    const tsel = selection(target)
    // children included as a list (hasMany, manyToMany) carry the target's list columns only
    const lsel = listSelection(target)
    if (rel.kind === 'belongsTo') {
      const fkKey = keyOf(res.meta.allColumns, rel.column)
      const targetIds = [...new Set(rows.map((r) => r[`__fk_${fkKey}`]).filter((v): v is string => typeof v === 'string'))]
      const q = targetIds.length
        ? [ctx.db.select(tsel).from(target.table).where(and(inArray(target.meta.idColumn, targetIds), visible))]
        : []
      plans.push({ name, rel, target, queries: q })
    } else if (rel.kind === 'hasOne') {
      const q = ctx.db
        .select({ ...tsel, __parent: hidden(rel.column, '__parent') })
        .from(target.table)
        .where(and(inArray(rel.column, ids), visible))
      plans.push({ name, rel, target, queries: [q] })
    } else if (rel.kind === 'hasMany') {
      // one small indexed query per parent (in the same batch): at most `limit` children each
      const fkKey = keyOf(target.meta.allColumns, rel.column)
      const list = target.meta.lists.find((l) => (l.filter ?? []).length === 1 && l.filter![0] === fkKey)!
      const sortCol = target.meta.allColumns[list.sort]!
      // the list's own order when it is fixed (ListSpec `dir`); otherwise newest first
      const fixed = fixedOrder(list)
      const orderBy = fixed
        ? orderForKeys(fixed.map((k) => ({ column: k.key === 'id' ? target.meta.idColumn : target.meta.allColumns[k.key]!, dir: k.dir })))
        : orderFor(sortCol, target.meta.idColumn, 'desc')
      const listVisible = visibleRows(target, ctx.user, { ownerByFilter: list.ownerFromFilter })
      // children in the Trash are not included (like the list without ?<trash>=true)
      const trashKey = target.meta.info.options.trash
      const notTrashed = trashKey ? eq(target.meta.allColumns[trashKey]!, false) : undefined
      const queries = ids.map((pid) =>
        ctx.db
          .select(lsel)
          .from(target.table)
          .where(and(eq(rel.column, pid), notTrashed, listVisible))
          .orderBy(...orderBy)
          .limit(rel.limit),
      )
      plans.push({ name, rel, target, queries })
    } else if (rel.limit >= rel.max) {
      // many-to-many, ONE query for all rows: writes cap links at `max` per row, so this reads at most
      // rows × max links (0 when there are none) — cheaper than one query per row
      // CROSS JOIN fixes the loop order in SQLite: the junction rows of these parents first (primary
      // key), then each target by id. A plain JOIN let SQLite start from the target table and read
      // every link of every target (measured: 125 rows instead of ~40 for 20 notes)
      const q = ctx.db
        .select({ ...lsel, __parent: hidden(rel.from, '__parent') })
        .from(rel.through)
        .crossJoin(target.table)
        .where(and(inArray(rel.from, ids), eq(target.meta.idColumn, rel.to), visible))
      plans.push({ name, rel, target, queries: [q] })
    } else {
      // many-to-many with a smaller include limit than `max`: one limited query per row (same batch)
      const queries = ids.map((pid) =>
        ctx.db
          .select(lsel)
          .from(rel.through)
          .crossJoin(target.table) // junction first, see above
          .where(and(eq(rel.from, pid), eq(target.meta.idColumn, rel.to), visible))
          .orderBy(asc(target.meta.idColumn))
          .limit(rel.limit),
      )
      plans.push({ name, rel, target, queries })
    }
  }

  const all = await readAll(
    ctx,
    plans.flatMap((p) => p.queries),
  )
  let i = 0
  for (const plan of plans) {
    const answers = all.slice(i, i + plan.queries.length)
    i += plan.queries.length
    const shown = (r: Row) => output(plan.target, r, ctx)
    const shownInList = (r: Row) => output(plan.target, r, ctx, {}, plan.target.meta.listKeys)
    if (plan.rel.kind === 'belongsTo') {
      const fkKey = keyOf(res.meta.allColumns, plan.rel.column)
      const byId = new Map((answers[0] ?? []).map((r) => [String(r.id), shown(r)]))
      rows.forEach((r, n) => (result[n]![plan.name] = byId.get(String(r[`__fk_${fkKey}`])) ?? null))
    } else if (plan.rel.kind === 'hasOne') {
      const byParent = new Map((answers[0] ?? []).map((r) => [String(r.__parent), shown(r)]))
      rows.forEach((r, n) => (result[n]![plan.name] = byParent.get(String(r.id)) ?? null))
    } else if (plan.rel.kind === 'manyToMany' && plan.queries.length === 1 && rows.length > 0 && plan.rel.limit >= plan.rel.max) {
      const byParent = new Map<string, Row[]>()
      for (const r of answers[0] ?? []) {
        const list = byParent.get(String(r.__parent)) ?? []
        list.push(r)
        byParent.set(String(r.__parent), list)
      }
      const limit = plan.rel.limit
      rows.forEach((r, n) => {
        const linked = (byParent.get(String(r.id)) ?? []).sort((a, b) => String(a.id).localeCompare(String(b.id))).slice(0, limit)
        result[n]![plan.name] = linked.map(shownInList)
      })
    } else {
      rows.forEach((_, n) => (result[n]![plan.name] = (answers[n] ?? []).map(shownInList)))
    }
  }
  return result
}

/** Hidden extra columns a select needs for `?include=` (the belongs-to foreign keys) */
export function includeExtras(res: AnyResource, names: string[]): Extras {
  const extras: Extras = {}
  const relations = (res.relations ?? {}) as Record<string, Relation>
  for (const name of names) {
    const rel = relations[name]!
    if (rel.kind === 'belongsTo') {
      const alias = `__fk_${keyOf(res.meta.allColumns, rel.column)}`
      extras[alias] = hidden(rel.column, alias)
    }
  }
  return extras
}

/**
 * Checks a belongs-to value the user wants to set (e.g. projectId): the row must exist AND be
 * linkable by this user. Same 400 either way, so nobody can test which ids exist. 1 read.
 */
export async function checkBelongsTo(ctx: CrudCtx, key: string, rel: BelongsTo, value: unknown) {
  if (value === null || value === undefined) return
  const target = rel.target()
  if (typeof value !== 'string') throw badRequest(`Invalid ${key}`)
  const found = await ctx.db
    .select({ id: target.meta.idColumn })
    .from(target.table)
    .where(and(eq(target.meta.idColumn, value), linkableRows(target, rel.linkable, ctx.user!)))
    .limit(1)
  if (found.length === 0) throw badRequest(`Invalid ${key}`)
}

/** Checks many-to-many ids (e.g. tagIds): de-duplicated, at most `max`, all linkable. 1 read */
export async function checkLinks(ctx: CrudCtx, input: string, rel: ManyToMany, ids: unknown): Promise<string[]> {
  if (!Array.isArray(ids) || ids.some((v) => typeof v !== 'string')) throw badRequest(`Invalid ${input}`)
  const unique = [...new Set(ids as string[])]
  if (unique.length > rel.max) throw badRequest(`At most ${rel.max} ${input}`)
  if (unique.length === 0) return []
  const target = rel.target()
  const found = await ctx.db
    .select({ n: sql<number>`count(*)` })
    .from(target.table)
    .where(and(inArray(target.meta.idColumn, unique), linkableRows(target, rel.linkable, ctx.user!)))
  if (Number(found[0]?.n ?? 0) !== unique.length) throw badRequest(`Invalid ${input}`)
  return unique
}
