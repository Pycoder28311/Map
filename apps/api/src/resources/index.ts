// Every real resource of the site, listed once. src/index.ts mounts each with .route(), and
// `npm run check:indexes` checks every declared list of each one uses an index.
// Empty for now: the CRUD system is only exercised by the test-only example tables (test/fixtures).
import type { AnyResource } from '../lib/crud'

export const resources: AnyResource[] = []
