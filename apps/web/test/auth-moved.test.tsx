import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { MOVED_AUTH_PAGES, MovedTo } from '../src/components/Routing'

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search + l.hash}</output>
}

// The same routes as routes/index.tsx: Map's old addresses go to BackendFormat's /auth/…, keeping ?token=… (links in old emails)
const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        {MOVED_AUTH_PAGES.map((page) => (
          <Route key={page} path={`/${page}`} element={<MovedTo path={`/auth/${page}`} />} />
        ))}
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )

describe('old sign-in addresses (docs/plans/52 P1)', () => {
  it.each(MOVED_AUTH_PAGES)('/%s goes to /auth/%s', (page) => {
    renderAt(`/${page}`)
    expect(screen.getByTestId('where').textContent).toBe(`/auth/${page}`)
  })

  it('keeps the reset token and the hash', () => {
    renderAt('/reset-password?token=abc123#x')
    expect(screen.getByTestId('where').textContent).toBe('/auth/reset-password?token=abc123#x')
  })
})
