// The project the user is on: the Dashboard shows it and the sidebar shows its objects, so both read it here. A key
// (`<resource>:<id>`), kept in this browser per user.
import { useSyncExternalStore } from 'react'

const storageKey = (userId: string) => `map:dashboard-page:${userId}`
const listeners = new Set<() => void>()
const cache = new Map<string, string | null>()

function read(userId: string): string | null {
  if (!cache.has(userId)) {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(storageKey(userId))
    } catch {
      // No storage: kept until reload
    }
    cache.set(userId, saved)
  }
  return cache.get(userId)!
}

export function selectProject(userId: string, key: string) {
  cache.set(userId, key)
  try {
    localStorage.setItem(storageKey(userId), key)
  } catch {
    // Storage full or blocked
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The stored selection (it may name a project that is gone: the reader then shows the first) */
export function useSelectedProject(userId: string | undefined) {
  const key = useSyncExternalStore(subscribe, () => (userId ? read(userId) : null))
  return [key, (next: string) => userId && selectProject(userId, next)] as const
}

/** The default project, the user's oldest: what is in no project shows in it */
export function defaultProjectOf<T extends Record<string, unknown>>(projects: T[]): T | undefined {
  return [...projects].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))[0]
}
