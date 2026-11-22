import type { Db } from '../db'
import { adminAudit } from '../db/schema'

export type AdminActionInput = {
  actorId: string
  action: string
  target: string
  targetId?: string | null
  /** The request body: secret fields are removed and the result capped before it is stored */
  changes?: unknown
  ip?: string | null
}

/** Fields never written to the audit log, wherever they appear */
const SECRET_KEYS = /pass(word)?|secret|token|key|hash/i

/** Longest `changes` JSON stored: enough to see what changed, never megabytes per row */
const CHANGES_MAX = 2000

/** The body as stored: secrets replaced by "[hidden]", long strings cut, the whole JSON capped */
export function auditChanges(body: unknown): string | null {
  if (body === undefined || body === null) return null
  const json = JSON.stringify(body, (key, value: unknown) => {
    if (key && SECRET_KEYS.test(key)) return '[hidden]'
    if (typeof value === 'string' && value.length > 200) return `${value.slice(0, 200)}…`
    return value
  })
  if (!json || json === '{}') return null
  return json.length > CHANGES_MAX ? `${json.slice(0, CHANGES_MAX)}…` : json
}

/** Writes one audit row. Called in the background: a failure is logged, never shown to the admin */
export async function logAdminAction(db: Db, input: AdminActionInput) {
  try {
    await db.insert(adminAudit).values({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      action: input.action.slice(0, 100),
      target: input.target.slice(0, 100),
      targetId: input.targetId ? input.targetId.slice(0, 200) : null,
      changes: auditChanges(input.changes),
      ip: input.ip ?? null,
    })
  } catch (err) {
    console.error('Could not write the admin audit log:', err instanceof Error ? err.message : err)
  }
}
