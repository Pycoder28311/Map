// Every real resource of the site, listed once. src/index.ts mounts each with .route(), and
// `npm run check:indexes` checks every declared list of each one uses an index.
// Add a table with the add-table skill (.claude/skills/add-table): one file in this folder, one
// line here, one .route() in src/index.ts, one line in CrudTables there.
import type { AnyResource } from '../lib/crud'
import { adminResources } from './admin'
import { articles } from './articles'
import { files } from './files'
import { folders } from './folders'
import { layouts } from './layouts'
import { maps } from './maps'
import { notes } from './notes'
import { projects } from './projects'

/** Every real resource: the public / own-rows ones at /api/<name> (src/index.ts), the admin ones at /api/admin/<name> */
export const resources: AnyResource[] = [projects, notes, folders, articles, maps, layouts, files, ...adminResources]
