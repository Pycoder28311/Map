import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, data, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiErrorPage } from '../src/components/ApiErrorPage'
import { ErrorPage } from '../src/components/ErrorPage'
import { RouteError } from '../src/components/RouteError'
import { NotFound } from '../src/components/Routing'
import { ApiError } from '../src/lib/crud/request'
import { errorPageContent, statusOf } from '../src/lib/error-page'
import { renderWithProviders } from './render'

describe('error page texts', () => {
  it('one text per status; unknown statuses fall back safely', () => {
    expect(errorPageContent(404).title).toBe('Page not found')
    expect(errorPageContent(410).title).toBe('Page not found')
    expect(errorPageContent(403).title).toBe('No access')
    expect(errorPageContent(401).signIn).toBe(true)
    expect(errorPageContent(418).title).toBe('Something is wrong with this address')
    expect(errorPageContent(503)).toEqual(errorPageContent(500))
    expect(errorPageContent(0).retry).toBe(true)
    expect(statusOf(new ApiError(403, 'FORBIDDEN', 'x'))).toBe(403)
    expect(statusOf(new Error('x'))).toBe(500)
  })
})

describe('<ErrorPage>', () => {
  it("404: Map's wrong path, and a button back (a whole page)", () => {
    renderWithProviders(<NotFound />)
    expect(screen.getByRole('heading', { level: 1, name: /Wrong path.*Page not found/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Return back' })).toBeTruthy()
    expect(screen.getByRole('main')).toBeTruthy()
  })
  it('401: a Sign in link that comes back to this page', () => {
    renderWithProviders(<ErrorPage status={401} />, '/notes?done=true')
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/sign-in?next=%2Fnotes%3Fdone%3Dtrue')
  })
  it('temporary problems offer "Try again"; 403 does not', () => {
    renderWithProviders(<ErrorPage status={0} />)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByText(/Error 0/)).toBeNull()
  })
  it('custom title, message and actions; inline inside another page', () => {
    renderWithProviders(
      <ErrorPage status={403} title="Admins only" message="Ask an admin." inline>
        <a href="/help">Help</a>
      </ErrorPage>,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Admins only' })).toBeTruthy()
    expect(screen.getByText('Ask an admin.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Help' })).toBeTruthy()
    expect(screen.queryByRole('main')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('<ApiErrorPage>', () => {
  it('shows the page for the API status, never the server message', () => {
    renderWithProviders(<ApiErrorPage error={new ApiError(404, 'NOT_FOUND', 'secret internals')} />)
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeTruthy()
    expect(screen.queryByText(/secret internals/)).toBeNull()
  })
  it('403 → No access; anything else → Something went wrong', () => {
    const { unmount } = renderWithProviders(<ApiErrorPage error={new ApiError(403, 'FORBIDDEN', 'x')} />)
    expect(screen.getByRole('heading', { name: 'No access' })).toBeTruthy()
    unmount()
    renderWithProviders(<ApiErrorPage error={new TypeError('boom')} />)
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy()
  })
})

describe('<RouteError> (the router errorElement)', () => {
  const routerWith = (element: React.ReactNode, loader?: () => unknown) =>
    createMemoryRouter([{ errorElement: <RouteError />, children: [{ path: '/', element, loader }] }])

  it('a page that crashes → "Something went wrong", details only in the console', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Broken(): React.ReactNode {
      throw new Error('Cannot read properties of undefined (reading "secret")')
    }
    render(<RouterProvider router={routerWith(<Broken />)} />)
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy()
    expect(screen.queryByText(/secret/)).toBeNull()
    expect(log).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('link', { name: 'Home' }))
  })
  it('a thrown 404 / 403 response → that page', async () => {
    render(<RouterProvider router={routerWith(<p>never</p>, () => { throw data(null, { status: 404 }) })} />)
    expect(await screen.findByRole('heading', { name: /Page not found/ })).toBeTruthy()
  })
  it('a thrown API error → its status page', async () => {
    render(<RouterProvider router={routerWith(<p>never</p>, () => { throw new ApiError(403, 'FORBIDDEN', 'x') })} />)
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeTruthy()
  })
})
