// Cache keys of the CRUD hooks. Every key starts with 'crud', then the base ('api' or 'admin'),
// then the table name, so:
// - the same name under /api and /api/admin never shares a cache;
// - clearPrivateCache() (lib/query.ts) drops all of them when the signed-in user changes;
// - one table's lists, rows or everything can be refreshed with one prefix.

export type CrudBase = 'api' | 'admin'
type Query = Record<string, string>

export const crudKeys = {
  /** Everything of one table */
  all: (base: CrudBase, name: string) => ['crud', base, name] as const,
  /** Every list of one table (any query, any include) */
  lists: (base: CrudBase, name: string) => ['crud', base, name, 'list'] as const,
  list: (base: CrudBase, name: string, query: Query, include: string) => ['crud', base, name, 'list', query, include] as const,
  /** Every cached copy of one row (with or without ?include=) */
  item: (base: CrudBase, name: string, id: string) => ['crud', base, name, 'item', id] as const,
  itemWith: (base: CrudBase, name: string, id: string, include: string) => ['crud', base, name, 'item', id, include] as const,
  /** GET /:id/<relation> lists of one table */
  children: (base: CrudBase, name: string) => ['crud', base, name, 'children'] as const,
  child: (base: CrudBase, name: string, id: string, relation: string, query: Query) => ['crud', base, name, 'children', id, relation, query] as const,
}

/** ?include= as one stable string: sorted, no duplicates ('' = none) */
export const includeKey = (include: readonly string[] | undefined) => [...new Set(include ?? [])].sort().join(',')
