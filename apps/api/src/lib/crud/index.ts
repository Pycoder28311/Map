// The reusable CRUD system. See docs/crud.md for how to add a table.
export { belongsTo, defineResource, hasMany, hasOne, manyToMany } from './define'
export type { Access, AnyResource, CrudCtx, Linkable, Operation, OpsOf, Resource, RowAccess, RowOf } from './define'
export { crudRoutes } from './routes'
export type { OutOf } from './routes'
export { accessOf, canEdit } from './share'
export { archived, createdAt, id, junction, ownerId, ref, rights, table, updatedAt } from './table'
export type { Role } from './table'
export type { Page } from './pagination'
