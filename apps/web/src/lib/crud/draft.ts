// Drafts: unsent form values kept in this tab (sessionStorage), so a form can come back after the
// user signs in again (401) or signs in again with a passkey (ADMIN_REAUTH_REQUIRED).
// - per tab, never sent anywhere, gone when the tab closes; at most 24 hours and 50 KB
// - saved under the user's id: another user never gets them
// - at sign-out every draft goes, EXCEPT one saved by a refused save ("kept"): a session that ended
//   looks exactly like a sign-out, and that draft is the whole point
// - storage blocked or full: everything here quietly does nothing
import { useSyncExternalStore } from 'react'

const PREFIX = 'crud-draft:'
export const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000
export const DRAFT_MAX_CHARS = 50_000

type Stored = { v: 1; savedAt: number; fingerprint: string; kept: boolean; values: Record<string, unknown> }

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

const storageKey = (userId: string, key: string) => `${PREFIX}${userId}:${key}`

/** The same text for the same values, whatever the key order (detects "the row changed since") */
export function fingerprint(values: unknown): string {
  const norm = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(norm)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
          )
        : v
  return JSON.stringify(norm(values) ?? null)
}

/** The draft of this form for this user, or null (missing, expired, broken, or for another version of the row) */
export function readDraft(userId: string, key: string, expectedFingerprint: string): Record<string, unknown> | null {
  const s = storage()
  if (!s) return null
  try {
    const raw = s.getItem(storageKey(userId, key))
    if (!raw) return null
    const d = JSON.parse(raw) as Stored
    const ok =
      d?.v === 1 &&
      typeof d.savedAt === 'number' &&
      Date.now() - d.savedAt < DRAFT_MAX_AGE_MS &&
      d.fingerprint === expectedFingerprint &&
      d.values !== null &&
      typeof d.values === 'object' &&
      !Array.isArray(d.values)
    if (!ok) {
      s.removeItem(storageKey(userId, key))
      return null
    }
    return d.values
  } catch {
    return null
  }
}

/** Saves a draft; `kept` = saved because a save was refused (survives the sign-out that follows) */
export function writeDraft(userId: string, key: string, fp: string, values: Record<string, unknown>, kept = false): boolean {
  const s = storage()
  if (!s) return false
  try {
    const text = JSON.stringify({ v: 1, savedAt: Date.now(), fingerprint: fp, kept, values } satisfies Stored)
    if (text.length > DRAFT_MAX_CHARS) {
      s.removeItem(storageKey(userId, key))
      return false
    }
    s.setItem(storageKey(userId, key), text)
    return true
  } catch {
    return false
  }
}

export function removeDraft(userId: string, key: string) {
  try {
    storage()?.removeItem(storageKey(userId, key))
  } catch {
    // storage blocked: nothing was saved either
  }
}

function eachDraft(fn: (storageKey: string, userId: string, d: Stored | null) => void) {
  const s = storage()
  if (!s) return
  try {
    const keys: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(PREFIX)) keys.push(k)
    }
    for (const k of keys) {
      let d: Stored | null = null
      try {
        d = JSON.parse(s.getItem(k) ?? 'null') as Stored | null
      } catch {
        d = null
      }
      fn(k, k.slice(PREFIX.length).split(':')[0] ?? '', d)
    }
  } catch {
    // storage blocked
  }
}

/**
 * The signed-in user changed (components/ClearCacheOnUserChange.tsx):
 * - to nobody (sign-out, or the session ended): every draft goes except "kept" ones
 * - to someone: every draft of any OTHER user goes
 */
export function clearDraftsOnUserChange(next: string | null) {
  const s = storage()
  eachDraft((k, owner, d) => {
    const remove = next === null ? !d?.kept : owner !== next
    if (remove) s?.removeItem(k)
  })
}

/** Every draft of every user in this tab */
export function clearAllDrafts() {
  const s = storage()
  eachDraft((k) => s?.removeItem(k))
}

// ── who owns new drafts: set by ClearCacheOnUserChange from the session (read only) ──
let draftUser: string | null = null
const listeners = new Set<() => void>()

export function setDraftUser(id: string | null) {
  if (id === draftUser) return
  draftUser = id
  for (const l of listeners) l()
}

/** The signed-in user's id for drafts (null = signed out: no drafts) */
export function useDraftUser() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => draftUser,
  )
}

/** Fields that must never be written to storage (the same pattern the admin audit log hides) */
export const SECRET_FIELD = /pass(word)?|secret|token|key|hash/i
