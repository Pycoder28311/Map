// Admin-only tables, listed once. src/routes/admin.ts mounts each under /api/admin/<name>, behind
// requireAdmin (active admin: passkey sign-in < 12 h ago), the ADMIN rate limit and the audit log.
// Every resource here must use access: 'admin' (checked when the Worker starts).
import type { AnyResource } from '../lib/crud'
import { demoAnnouncements } from './demo'

export const adminResources: AnyResource[] = [demoAnnouncements]
