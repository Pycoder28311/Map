// What a person's plan allows, and how much of it they use (docs/plans/42). Only shown: nothing is blocked yet (no limits enforced on the
// server, no payments). Every account is on the Free plan.

/**
 * The Free plan's limits. The numbers are placeholders to confirm (docs/plans/42, open item 2); `storageMb` counts the map files and the
 * uploaded images
 */
export const FREE_PLAN = { articles: 200, maps: 20, notes: 500, storageMb: 100 } as const

export type PlanName = 'free'
export type UsageKey = keyof typeof FREE_PLAN

/** One thing counted: how much is used of how much the plan allows (storage in MB, the others in rows) */
export type UsageItem = { key: UsageKey; label: string; used: number; limit: number }

/** GET /api/usage */
export type Usage = { plan: PlanName; items: UsageItem[] }

/** What a usage bar shows: under 80 % fine, then a warning, and at the limit full */
export function usageLevel(item: Pick<UsageItem, 'used' | 'limit'>): 'ok' | 'warn' | 'full' {
  const share = item.limit > 0 ? item.used / item.limit : 1
  return share >= 1 ? 'full' : share > 0.8 ? 'warn' : 'ok'
}

export const USAGE_LABEL: Record<UsageKey, string> = { articles: 'Articles', maps: 'Maps', notes: 'Notes', storageMb: 'Storage' }
