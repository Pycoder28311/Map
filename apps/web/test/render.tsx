/* oxlint-disable react/only-export-components -- test helpers, not app code */
import { QueryClientProvider } from '@tanstack/react-query'
import { render, renderHook } from '@testing-library/react'
import { useState, type ReactNode } from 'react'
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router'
import { queryClient } from '../src/lib/query'

/** Shows where the router is, so tests can check redirects; and a link to leave the page */
function Where() {
  const l = useLocation()
  return (
    <>
      <output data-testid="where">{l.pathname + l.search}</output>
      <Link to="/elsewhere">Elsewhere</Link>
    </>
  )
}

/** A data router like main.tsx's (useBlocker needs one); every address renders the children */
export function Providers({ children, route = '/page' }: { children: ReactNode; route?: string }) {
  const [router] = useState(() =>
    createMemoryRouter(
      [
        {
          path: '*',
          element: (
            <>
              {children}
              <Where />
            </>
          ),
        },
      ],
      { initialEntries: [route] },
    ),
  )
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export const renderWithProviders = (ui: ReactNode, route?: string) => render(<Providers route={route}>{ui}</Providers>)

export const renderHookWithProviders = <T,>(hook: () => T, route?: string) =>
  renderHook(hook, { wrapper: ({ children }) => <Providers route={route}>{children}</Providers> })
