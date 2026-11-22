import { useMemo, useState, type ReactNode } from 'react'
import { AppContextProvider, type AppContextValue } from './app-context'

/** Gives every page the app context (main.tsx). Read it with useAppContext() */
export function AppProvider({ children }: { children: ReactNode }) {
  const [example, setExample] = useState('')
  // the same object until something changes, so components using it don't re-render for nothing
  const value = useMemo<AppContextValue>(() => ({ appName: 'BackendFormat', example, setExample }), [example])
  return <AppContextProvider value={value}>{children}</AppContextProvider>
}
