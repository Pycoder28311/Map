import { eq, sql, type SQL } from 'drizzle-orm'
import type { AnyResource, CrudUser, Linkable } from './define'
import { forbidden, unauthorized } from './errors'

const isAdmin = (user: CrudUser | null) => user?.role === 'admin'

/** May this user READ the resource at all? (401 signed out, 403 not allowed) */
export function assertCanRead(res: AnyResource, user: CrudUser | null) {
  if ((res.access === 'owner' || res.access === 'shared') && !user) throw unauthorized()
  if (res.access === 'admin') {
    if (!user) throw unauthorized()
    if (!isAdmin(user)) throw forbidden()
  }
}

/** May this user WRITE (create / update / remove)? */
export function assertCanWrite(res: AnyResource, user: CrudUser | null) {
  if (!user) throw unauthorized()
  if ((res.access === 'public-read' || res.access === 'admin') && !isAdmin(user)) throw forbidden()
}

/** Matches no row: used when a user may not see any row of a table (e.g. in ?include=) */
const NONE = sql`0 = 1`

/**
 * Which rows of `res` this user can SEE, as a WHERE condition (undefined = all rows).
 * owner → only their rows · public-* → all · admin → all for admins, none for others.
 * shared → their own rows in lists and includes; one row shared with them is read by lib/crud/share.ts.
 */
export function visibleRows(res: AnyResource, user: CrudUser | null, opts: { ownerByFilter?: boolean } = {}): SQL | undefined {
  if (res.access === 'owner' || res.access === 'shared') {
    if (!user) return NONE
    // a list whose index starts with an own-rows link (ownerFromFilter): "+column" keeps SQLite from
    // choosing the owner's index instead (same condition, same security; only the index choice)
    if (opts.ownerByFilter) return sql`+${res.meta.ownerColumn!} = ${sql.param(user.id, res.meta.ownerColumn!)}`
    return eq(res.meta.ownerColumn!, user.id)
  }
  if (res.access === 'admin') return isAdmin(user) ? undefined : NONE
  return undefined
}

/**
 * Which rows this user can CHANGE or DELETE, as a WHERE condition. It goes INTO the update/delete
 * statement itself, so someone else's row simply isn't matched (404), never a check after the fact.
 */
export function changeableRows(res: AnyResource, user: CrudUser): SQL | undefined {
  // shared: removing stays the owner's; an editor's update uses lib/crud/share.ts (editableRows)
  if (res.access === 'owner' || res.access === 'shared') return eq(res.meta.ownerColumn!, user.id)
  if (res.access === 'public-owner') return isAdmin(user) ? undefined : eq(res.meta.ownerColumn!, user.id)
  return undefined // public-read / admin: assertCanWrite already required an admin
}

/** Which rows of `target` this user may LINK to (for belongs-to / many-to-many writes) */
export function linkableRows(target: AnyResource, linkable: Linkable, user: CrudUser): SQL | undefined {
  if (linkable === 'owner') return eq(target.meta.ownerColumn!, user.id)
  if (linkable === 'admin') return isAdmin(user) ? undefined : NONE
  return visibleRows(target, user) // 'public': any row the user can see
}
