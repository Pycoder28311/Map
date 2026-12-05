import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The page's config (lib/app-config.ts) and Better Auth's client, both stand-ins: no request is real
const config = vi.hoisted(() => ({ appName: 'Map', email: true, google: false, turnstileSiteKey: null, securityLog: false, emailVerification: true, uploads: false, filesUrl: null, emailCodes: true }))
vi.mock('../src/lib/app-config', () => ({ appConfig: config }))
const auth = vi.hoisted(() => ({
  refetch: vi.fn(async () => {}),
  sendVerificationOtp: vi.fn(async () => ({ data: { success: true }, error: null })),
  signInEmailOtp: vi.fn(async () => ({ data: {}, error: null })),
  signInEmail: vi.fn(async () => ({ data: {}, error: null })),
}))
vi.mock('../src/lib/auth-client', () => ({
  useSession: () => ({ data: null, isPending: false, refetch: auth.refetch }),
  signIn: { email: auth.signInEmail, social: vi.fn() },
  authClient: { emailOtp: { sendVerificationOtp: auth.sendVerificationOtp }, signIn: { emailOtp: auth.signInEmailOtp } },
  captchaHeaders: () => undefined,
  errorMessage: (e: { message?: string } | null) => e?.message ?? null,
}))

const { default: SignIn } = await import('../src/routes/auth/sign-in')

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname}</output>
}
const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/auth/sign-in" element={<SignIn />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  config.emailCodes = true
  vi.clearAllMocks()
})

describe('sign-in with an email code (Map, docs/plans/52 P3)', () => {
  it('sends a code to the email, signs in with it, then goes where it was asked', async () => {
    const user = userEvent.setup()
    renderAt('/auth/sign-in?next=%2Fprofile')
    await user.click(screen.getByRole('button', { name: 'Sign in with an email code' }))
    await user.type(screen.getByLabelText('Email'), 'Ann@Example.com ')
    await user.click(screen.getByRole('button', { name: 'Send code' }))
    expect(auth.sendVerificationOtp).toHaveBeenCalledWith({ email: 'ann@example.com', type: 'sign-in', fetchOptions: undefined })

    expect(screen.getByText(/we sent it a 6-digit code/)).toBeTruthy()
    await user.type(screen.getByLabelText('6-digit code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(auth.signInEmailOtp).toHaveBeenCalledWith({ email: 'Ann@Example.com', otp: '123456' })
    expect(auth.refetch).toHaveBeenCalled()
    expect((await screen.findByTestId('where')).textContent).toBe('/profile')
  })

  it('shows the error of a wrong code and stays', async () => {
    auth.signInEmailOtp.mockResolvedValueOnce({ data: null, error: { code: 'INVALID_OTP', message: 'Wrong code. Check it, or send a new one.' } } as never)
    const user = userEvent.setup()
    renderAt('/auth/sign-in')
    await user.click(screen.getByRole('button', { name: 'Sign in with an email code' }))
    await user.type(screen.getByLabelText('Email'), 'ann@example.com')
    await user.click(screen.getByRole('button', { name: 'Send code' }))
    await user.type(screen.getByLabelText('6-digit code'), '000000')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong code')
    expect(screen.queryByTestId('where')).toBeNull()
  })

  it('has no code sign-in when the server has EMAIL_CODES off; the password form is the start', () => {
    config.emailCodes = false
    renderAt('/auth/sign-in')
    expect(screen.queryByRole('button', { name: 'Sign in with an email code' })).toBeNull()
    expect(screen.getByLabelText('Password')).toBeTruthy()
  })
})
