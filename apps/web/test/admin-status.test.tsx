import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markAdminReauthRequired, useAdminStatus } from '../src/lib/admin-status'

type Data = { user: Record<string, unknown>; session: Record<string, unknown> } | null
let data: Data = null
vi.mock('../src/lib/auth-client', () => ({ useSession: () => ({ data, isPending: false }) }))

const HOUR = 60 * 60 * 1000
const admin = { id: 'u1', role: 'admin', banned: false, banExpires: null }
const passkeySession = (id: string, ageMs = HOUR) => ({ id, strongAuth: true, impersonatedBy: null, createdAt: new Date(Date.now() - ageMs).toISOString() })

describe('useAdminStatus: the server rule (isActiveAdmin) on the session the site already has', () => {
  beforeEach(() => {
    data = null
  })

  it('an admin with a recent passkey sign-in is active', () => {
    data = { user: admin, session: passkeySession('s1') }
    expect(renderHook(() => useAdminStatus()).result.current).toEqual({ isPending: false, isAdmin: true, adminActive: true, passkeySession: true })
  })

  it('not active: password session, older than 12 hours, banned, not admin, signed out', () => {
    data = { user: admin, session: { ...passkeySession('s2'), strongAuth: false } }
    expect(renderHook(() => useAdminStatus()).result.current).toMatchObject({ isAdmin: true, adminActive: false, passkeySession: false })
    data = { user: admin, session: passkeySession('s3', 12 * HOUR + 1000) }
    expect(renderHook(() => useAdminStatus()).result.current.adminActive).toBe(false)
    data = { user: { ...admin, banned: true }, session: passkeySession('s4') }
    expect(renderHook(() => useAdminStatus()).result.current.adminActive).toBe(false)
    data = { user: { ...admin, role: 'user' }, session: passkeySession('s5') }
    expect(renderHook(() => useAdminStatus()).result.current).toMatchObject({ isAdmin: false, adminActive: false })
    data = null
    expect(renderHook(() => useAdminStatus()).result.current).toMatchObject({ isAdmin: false, adminActive: false, passkeySession: false })
  })

  it('when the server answers ADMIN_REAUTH_REQUIRED, the server wins for that session; a new sign-in starts fresh', () => {
    data = { user: admin, session: passkeySession('s6') }
    const h = renderHook(() => useAdminStatus())
    expect(h.result.current.adminActive).toBe(true)
    act(() => markAdminReauthRequired('s6'))
    expect(h.result.current.adminActive).toBe(false)
    data = { user: admin, session: passkeySession('s7') } // a new passkey sign-in = a new session
    h.rerender()
    expect(h.result.current.adminActive).toBe(true)
  })
})
