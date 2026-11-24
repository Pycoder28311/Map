import { act, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { crudErrorMessage, fieldErrors, useCrudErrorHandler } from '../src/lib/crud'
import { ApiError } from '../src/lib/crud/request'
import { renderHookWithProviders } from './render'

const refetch = vi.fn()
vi.mock('../src/lib/auth-client', () => ({ useSession: () => ({ data: { session: { id: 'session-1' }, user: {} }, refetch }) }))
const marked = vi.fn()
vi.mock('../src/lib/admin-status', () => ({ markAdminReauthRequired: (id: string) => marked(id) }))

const err = (status: number, code: string, message = code) => new ApiError(status, code, message)

describe('crudErrorMessage', () => {
  it('a readable message for every code', () => {
    expect(crudErrorMessage(null)).toBe('')
    expect(crudErrorMessage(err(404, 'NOT_FOUND'))).toMatch(/doesn't exist/)
    expect(crudErrorMessage(err(409, 'ALREADY_EXISTS'))).toBe('This already exists.')
    expect(crudErrorMessage(err(409, 'HAS_RELATED_ITEMS'))).toMatch(/related items/)
    expect(crudErrorMessage(err(400, 'INVALID_REFERENCE'))).toMatch(/linked item/)
    expect(crudErrorMessage(err(413, 'PAYLOAD_TOO_LARGE'))).toMatch(/too large/)
    expect(crudErrorMessage(err(429, 'WHATEVER'))).toMatch(/Too many/)
    expect(crudErrorMessage(err(0, 'NETWORK_ERROR'))).toMatch(/Network/)
    expect(crudErrorMessage(err(403, 'ADMIN_REAUTH_REQUIRED'))).toMatch(/passkey/)
  })
  it('server messages for validation; never internals for 5xx or non-API errors', () => {
    expect(crudErrorMessage(err(400, 'VALIDATION_ERROR', 'title: Too short'))).toBe('title: Too short')
    expect(crudErrorMessage(err(500, 'INTERNAL_ERROR', 'SQLITE_ERROR: no such table'))).toBe('Something went wrong. Please try again.')
    expect(crudErrorMessage(new Error('TypeError at line 3'))).toBe('Something went wrong. Please try again.')
  })
})

describe('fieldErrors', () => {
  it('maps "field: message" to the field', () => {
    expect(fieldErrors(err(400, 'VALIDATION_ERROR', 'title: Too short'))).toEqual({ title: 'Too short' })
    expect(fieldErrors(err(400, 'VALIDATION_ERROR', 'tagIds.3: Invalid'))).toEqual({ tagIds: 'Invalid' })
    expect(fieldErrors(err(400, 'VALIDATION_ERROR', 'body: Unrecognized key'))).toEqual({ body: 'Unrecognized key' })
    expect(fieldErrors(err(400, 'BAD_REQUEST', 'title: x'))).toEqual({})
    expect(fieldErrors(err(400, 'VALIDATION_ERROR', 'Invalid body'))).toEqual({})
  })
})

describe('useCrudErrorHandler', () => {
  it('401 → sign-in, coming back to this page', () => {
    const h = renderHookWithProviders(() => useCrudErrorHandler(), '/demo/notes?done=true')
    let handled = false
    act(() => {
      handled = h.result.current(err(401, 'UNAUTHORIZED'))
    })
    expect(handled).toBe(true)
    expect(screen.getByTestId('where').textContent).toBe('/auth/sign-in?next=%2Fdemo%2Fnotes%3Fdone%3Dtrue')
  })
  it('ADMIN_REAUTH_REQUIRED → this session marked not active + session reloaded (RequireAdmin then asks for a passkey)', () => {
    const h = renderHookWithProviders(() => useCrudErrorHandler())
    expect(h.result.current(err(403, 'ADMIN_REAUTH_REQUIRED'))).toBe(true)
    expect(marked).toHaveBeenCalledWith('session-1')
    expect(refetch).toHaveBeenCalled()
  })
  it('leaves everything else to the caller', () => {
    const h = renderHookWithProviders(() => useCrudErrorHandler())
    expect(h.result.current(err(403, 'FORBIDDEN'))).toBe(false)
    expect(h.result.current(new Error('x'))).toBe(false)
  })
})
