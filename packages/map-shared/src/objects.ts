// What every object table's API takes (docs/plans/49): the fields of projects, notes, folders, articles and maps that are not their
// own content. Each table's file (projects.ts, notes.ts, …) builds its create and update schemas from these and from its fields in
// data.config.ts (the forms read the same fields, so the app and the API check the same rules).
import { z } from 'zod'
import { positionField } from './position'

/** A row's id (database v2: a UUID) */
export const rowId = z.uuid()

/** The owner's own place for a row: their pin, its place in a list, its Trash flag */
export const placeFields = { pinned: z.boolean(), position: positionField, archived: z.boolean() }

/** Who may read a shared row besides its people: `public` = anyone signed in. The owner's only */
export const visibilityField = z.enum(['private', 'public'])

/** A row's parent: a project or a folder (at most one) */
export const parentFields = { projectId: rowId.nullable(), folderId: rowId.nullable() }

/** The version a save changes (versioned rows): 409 when another was saved since */
export const baseVersion = z.number().int().min(0)

/** A check across fields, for `.refine(...rule)` */
export type FieldsRule = [check: (v: Record<string, unknown>) => boolean, error: { message: string; path: PropertyKey[] }]

const isEmpty = (value: unknown) => value === undefined || value === null || value === ''

/** A new row needs one of these fields not empty */
export const needsOneOf = (keys: readonly string[]): FieldsRule => [
  (v) => keys.some((key) => !isEmpty(v[key])),
  { message: `Needs ${keys.join(' or ')}`, path: [keys[0]!] },
]

/** At most one parent: a project or a folder */
export const oneParent: FieldsRule = [(v) => !(v.projectId && v.folderId), { message: 'A row is in a project or in a folder, not both', path: ['folderId'] }]
