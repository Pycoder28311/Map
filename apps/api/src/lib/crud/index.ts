// The reusable CRUD system. See docs/crud.md for how to add a table.
export { belongsTo, defineResource, hasMany, hasOne, manyToMany } from './define'
export type { Access, AnyResource, CrudCtx, Linkable, Operation, OpsOf, Resource, RowOf } from './define'
export { crudRoutes } from './routes'
export type { OutOf } from './routes'
export { archived, createdAt, id, junction, ownerId, ref, table, updatedAt } from './table'
export type { Page } from './pagination'
