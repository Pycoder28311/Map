import { useState } from 'react'

const storageKey = (userId: string) => `map:dashboard-sections:${userId}`
type Choices = Record<string, boolean>

function load(userId: string | undefined): Choices {
  if (!userId) return {}
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Choices) : {}
  } catch {
    return {}
  }
}

/** Which Dashboard sections are open: what the user chose (by section id, kept in this browser per user), else the section's default */
export function useOpenSections(userId: string | undefined) {
  const [state, setState] = useState(() => ({ userId, choices: load(userId) }))
  if (state.userId !== userId) setState({ userId, choices: load(userId) })

  const setOpen = (section: string, open: boolean) => {
    const choices = { ...state.choices, [section]: open }
    setState({ userId, choices })
    if (!userId) return
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(choices))
    } catch {
      // Storage full or blocked: kept until reload
    }
  }

  return { isOpen: (section: string, byDefault = true) => state.choices[section] ?? byDefault, setOpen }
}
