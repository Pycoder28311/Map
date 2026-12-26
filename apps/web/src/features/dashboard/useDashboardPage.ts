import { useState } from 'react'

const storageKey = (userId: string) => `map:dashboard-page:${userId}`

function load(userId: string | undefined): string | null {
  if (!userId) return null
  try {
    return localStorage.getItem(storageKey(userId))
  } catch {
    return null
  }
}

/** Which project the Dashboard shows (`<resource>:<id>`, or `orphans`), kept in this browser per user; `asked` wins at first */
export function useDashboardPage(userId: string | undefined, asked: string | null) {
  const [state, setState] = useState(() => ({ userId, page: asked ?? load(userId) }))
  if (state.userId !== userId) setState({ userId, page: asked ?? load(userId) })

  const setPage = (page: string) => {
    setState({ userId, page })
    if (!userId) return
    try {
      localStorage.setItem(storageKey(userId), page)
    } catch {
      // Storage full or blocked: kept until reload
    }
  }

  return [state.page, setPage] as const
}
