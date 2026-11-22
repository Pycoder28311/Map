// Admin-only tables, listed once. src/routes/admin.ts mounts each under /api/admin/<name>, behind
// requireAdmin (active admin: passkey sign-in < 12 h ago), the ADMIN rate limit and the audit log.
// Every resource here must use access: 'admin' (checked when the Worker starts).
// Empty for now: add a resource made with defineResource (docs/crud.md) to give it admin pages.
import type { AnyResource } from '../lib/crud'

export const adminResources: AnyResource[] = []
