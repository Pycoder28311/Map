// Admin-only tables, listed once. src/routes/admin.ts mounts each under /api/admin/<name>, behind
// requireAdmin (active admin: passkey sign-in < 12 h ago; others get 404) and the ADMIN rate limit.
// Every resource here must use access: 'admin' (checked when the Worker starts).
// Add one with the add-table skill (.claude/skills/add-table), e.g.:
//   import { announcements } from './announcements'
//   export const adminResources: AnyResource[] = [announcements]
import type { AnyResource } from '../lib/crud'

export const adminResources: AnyResource[] = []
