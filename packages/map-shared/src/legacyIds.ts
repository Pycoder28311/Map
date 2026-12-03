// POST /api/legacy-ids (docs/plans/49 P4): old number ids (in saved addresses, layouts, the browser's storage) → the new ones, for
// 60 days after the move to database v2. Only for rows the caller may read
import { z } from 'zod'

/** The kinds of row an old key can name, as panel keys spell them (`note:5`) */
export const LEGACY_KINDS = ['project', 'note', 'folder', 'article', 'map', 'layout'] as const
export type LegacyKind = (typeof LEGACY_KINDS)[number]

/** `note:5`: a kind and an old number id */
export const legacyKey = z.string().regex(new RegExp(`^(${LEGACY_KINDS.join('|')}):[1-9]\\d{0,14}$`), 'Not an old key')

export const legacyIdsRequest = z.object({ keys: z.array(legacyKey).min(1).max(100) }).strict()

/** Old key → new id, only for the keys found (a key the caller may not read is left out, like one that never existed) */
export type LegacyIdsAnswer = { ids: Record<string, string> }
