import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Session = { data: unknown; isPending: boolean; error: { status: number } | null; refetch: () => Promise<void> }
const session = vi.hoisted(() => ({ current: null as unknown as Session }))
vi.mock('../src/lib/auth-client', () => ({ useSession: () => session.current }))
const { RequireAuth } = await import('../src/components/RequireAuth')

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search}</output>
}

const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/auth/sign-in" element={<Where />} />
        <Route path="*" element={<RequireAuth>inside</RequireAuth>} />
      </Routes>
    </MemoryRouter>,
  )

describe('RequireAuth (docs/plans/53)', () => {
  beforeEach(() => {
    session.current = { data: null, isPending: false, error: null, refetch: vi.fn(async () => {}) }
  })

  it('shows the page to a signed-in user', () => {
    session.current.data = { user: { id: 'u' } }
    renderAt('/dashboard')
    expect(screen.getByText('inside')).toBeTruthy()
  })

  it('sends a signed-out visitor to sign in, and back afterwards', () => {
    renderAt('/workspace?panels=note:1')
    expect(screen.getByTestId('where').textContent).toBe('/auth/sign-in?next=%2Fworkspace%3Fpanels%3Dnote%3A1')
  })

  it('a failed session request (429) is not "signed out": it says so and offers to try again', () => {
    session.current.error = { status: 429 }
    renderAt('/dashboard')
    expect(screen.queryByTestId('where')).toBeNull()
    expect(screen.getByText('Too many requests')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('a 401 is signed out', () => {
    session.current.error = { status: 401 }
    renderAt('/dashboard')
    expect(screen.getByTestId('where').textContent).toBe('/auth/sign-in?next=%2Fdashboard')
  })
})
