// THE DATA CONFIG: every table of the app, in one place, as the APP reads it: the contract (zod) and the types come from it (table.ts),
// and the app makes its API calls, lists and forms from it (apps/web/src/resources/createResource.ts). How: instructions/data-config.md.
//
// The server no longer reads it (docs/plans/49): its tables are apps/api/src/db/schema.ts and apps/api/src/resources/<table>.ts, whose
// zod schemas (packages/map-shared/src/<table>.ts) take each field's rule from here, so the app and the API check the same rules.
// docs/plans/51 moves the app to BackendFormat's client and decides what stays here.
import { autolinkers, EMPTY_AUTOLINKERS } from './autolinkers'
import { field } from './fields'
import { EMPTY_INFOBOX, infobox } from './infobox'
import { defineTables, type FilterOf, type InputOf, type ItemOf, type ListItemOf, type UpdateOf } from './table'

/** Pinned first, then by position, then by id */
const ORDERED = { pinned: true, position: true } as const

/**
 * A pane of a layout, as its panel key (`note:5`, `notes`, `dashboard`: features/workspace/layout.ts panelKey), or empty (no pane there).
 * The first of the four is never empty (requireOneOf)
 */
const PANE = field.text(64, { pattern: /^$|^[a-z][A-Za-z0-9-]*(:[^\s:]{1,40})?$/ })
/** A line's place in the workspace in thousandths (0.2–0.8 of its width or height: the app's MIN and MAX) */
const LINE = field.int({ min: 200, max: 800, default: 500 })
/** The bottom row's / right column's own line of a 2×2 layout: the same range, or 0 for "joined with the other half" */
const HALF_LINE = field.int({ min: 0, max: 800, default: 0 })

/** What a linked row can point at as its parent: its `objectType`, and the table that type is (ownedRepo checks the parent there) */
const PARENT = { types: { project: 'projects', folder: 'folders' } } as const

export const DATA = defineTables({
  projects: {
    access: 'owner',
    share: true,
    explore: true,
    order: ORDERED,
    fields: { title: field.text(200), content: field.richText() },
    preview: 'content',
    requireOneOf: ['title', 'content'],
  },
  notes: {
    access: 'owner',
    share: true,
    order: ORDERED,
    fields: { title: field.text(200), content: field.richText() },
    preview: 'content',
    requireOneOf: ['title', 'content'],
    link: PARENT,
    // What the note is about (docs/plans/38): one map (or a node of it) or one article at most
    attach: { types: { map: 'maps', article: 'articles' } },
  },
  folders: {
    access: 'owner',
    share: true,
    explore: true,
    order: ORDERED,
    fields: { title: field.text(200), description: field.plainText(2000) },
    requireOneOf: ['title'],
    link: PARENT,
  },
  articles: {
    access: 'owner',
    share: true,
    explore: true,
    order: ORDERED,
    fields: { title: field.text(200), content: field.richText(), infobox: field.json(infobox, EMPTY_INFOBOX), autolinkers: field.json(autolinkers, EMPTY_AUTOLINKERS) },
    // The autolinkers are the editors' (the links they made are in the text) and big: not in lists, not in a reader's copy
    omitFromLists: ['autolinkers'],
    editorFields: ['autolinkers'],
    preview: 'content',
    requireOneOf: ['title', 'content'],
    link: PARENT,
  },
  // A map (docs/plans/38): its name and its branch group here; everything drawn on it is one file in R2 (the `maps` routes), whose
  // key and version are columns of the backend's own (not fields: no client writes them)
  maps: {
    access: 'owner',
    // Shared with collaborators (docs/plans/40): its row like the others, its file through the maps routes' own access check
    share: true,
    explore: true,
    order: ORDERED,
    // branchOf: the first map of its branch group (0: not a branch); set by the branch route (features/board/branches.ts)
    fields: { title: field.text(200), branchOf: field.int() },
    requireOneOf: ['title'],
  },
  // A saved pane layout (the sidebar's Layouts section): its shape, its up to four panes and its lines. Newest first. Archived = in the
  // Trash. No screen of its own: only the Trash shows it besides the Layouts section (resources.config.ts)
  layouts: {
    access: 'owner',
    order: { pinned: false, position: false },
    fields: {
      template: field.text(16, { pattern: /^(1|2-cols|2-rows|3-left|3-right|3-top|3-bottom|4)$/, default: '1' }),
      splitX: LINE,
      splitY: LINE,
      splitX2: HALF_LINE,
      splitY2: HALF_LINE,
      panelA: PANE,
      panelB: PANE,
      panelC: PANE,
      panelD: PANE,
    },
    requireOneOf: ['panelA'],
  },
})

/** The tables' names (config keys) */
export type TableName = keyof typeof DATA
export const TABLE_NAMES = Object.keys(DATA) as TableName[]

/** The tables whose rows can be shared (`share: true`), by name: object_rights.object_type is one of them */
export const SHAREABLE = ['projects', 'notes', 'folders', 'articles', 'maps'] as const satisfies readonly TableName[]
export type ShareableName = (typeof SHAREABLE)[number]
export const isShareable = (name: string): name is ShareableName => (SHAREABLE as readonly string[]).includes(name)

/**
 * The tables a person can be invited to collaborate on (docs/plans/40): every shareable one but notes (a note keeps the collaborators
 * it had, and gets no new ones)
 */
export const INVITABLE = ['projects', 'folders', 'articles', 'maps'] as const satisfies readonly ShareableName[]
export type InvitableName = (typeof INVITABLE)[number]

/** The tables whose public rows the Explore page lists (`explore: true`, docs/plans/41): not notes, which are personal */
export const EXPLORABLE = ['projects', 'folders', 'articles', 'maps'] as const satisfies readonly ShareableName[]
export type ExplorableName = (typeof EXPLORABLE)[number]
export const isInvitable = (name: string): name is InvitableName => (INVITABLE as readonly string[]).includes(name)

/** The types of one table, e.g. `Item<'notes'>` */
export type Item<N extends TableName> = ItemOf<(typeof DATA)[N]>
export type ListItem<N extends TableName> = ListItemOf<(typeof DATA)[N]>
export type Input<N extends TableName> = InputOf<(typeof DATA)[N]>
export type Update<N extends TableName> = UpdateOf<(typeof DATA)[N]>
export type Filter<N extends TableName> = FilterOf<(typeof DATA)[N]>
