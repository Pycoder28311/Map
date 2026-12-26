import { useState } from 'react'

const storageKey = (userId: string) => `map:dashboard-layout:${userId}`

/** `columns`: Content beside Maps, each section on its shade. `rows`: every section one row across the page, with no shade */
export type SectionLayout = 'columns' | 'rows'

function load(userId: string | undefined): SectionLayout {
  try {
    return userId && localStorage.getItem(storageKey(userId)) === 'rows' ? 'rows' : 'columns'
  } catch {
    return 'columns'
  }
}

/** How the Dashboard's sections look, kept in this browser per user */
export function useSectionLayout(userId: string | undefined) {
  const [state, setState] = useState(() => ({ userId, layout: load(userId) }))
  if (state.userId !== userId) setState({ userId, layout: load(userId) })

  const setLayout = (layout: SectionLayout) => {
    setState({ userId, layout })
    if (!userId) return
    try {
      localStorage.setItem(storageKey(userId), layout)
    } catch {
      // Storage full or blocked: kept until reload
    }
  }

  return [state.layout, setLayout] as const
}
