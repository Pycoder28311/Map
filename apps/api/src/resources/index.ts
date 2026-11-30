// Every real resource of the site, listed once. src/index.ts mounts each with .route(), and
// `npm run check:indexes` checks every declared list of each one uses an index.
// Add a table with the add-table skill (.claude/skills/add-table): one file in this folder, one
// line here, one .route() in src/index.ts, one line in CrudTables there.
import type { AnyResource } from '../lib/crud'
import { adminResources } from './admin'
import { files } from './files'

/** Every real resource: the public / own-rows ones at /api/<name> (src/index.ts), the admin ones at /api/admin/<name> */
export const resources: AnyResource[] = [files, ...adminResources]
