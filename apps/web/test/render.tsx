/* oxlint-disable react/only-export-components -- test helpers, not app code */
import { QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { queryClient } from '../src/lib/query'

/** Shows where the router is, so tests can check redirects */
function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search}</output>
}

export function Providers({ children, route = '/page' }: { children: ReactNode; route?: string }) {
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="*" element={<>{children}<Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

export const renderWithProviders = (ui: ReactNode, route?: string) => render(<Providers route={route}>{ui}</Providers>)

export const renderHookWithProviders = <T,>(hook: () => T, route?: string) =>
  renderHook(hook, { wrapper: ({ children }) => <Providers route={route}>{children}</Providers> })
