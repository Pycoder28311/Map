// Every real resource of the site, listed once. src/index.ts mounts each with .route(), and
// `npm run check:indexes` checks every declared list of each one uses an index.
import type { AnyResource } from '../lib/crud'
import { adminResources } from './admin'
import { demoNotes, demoProjects, demoTags } from './demo'

/** Every real resource: the demo ones at /api/<name> (src/index.ts), the admin ones at /api/admin/<name> */
export const resources: AnyResource[] = [demoProjects, demoNotes, demoTags, ...adminResources]
