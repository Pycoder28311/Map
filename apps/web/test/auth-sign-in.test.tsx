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
  requestPasswordReset: vi.fn(async () => ({ data: {}, error: null })),
}))
vi.mock('../src/lib/auth-client', () => ({
  useSession: () => ({ data: null, isPending: false, refetch: auth.refetch }),
  signIn: { email: auth.signInEmail, social: vi.fn() },
  authClient: { emailOtp: { sendVerificationOtp: auth.sendVerificationOtp }, signIn: { emailOtp: auth.signInEmailOtp }, requestPasswordReset: auth.requestPasswordReset },
  captchaHeaders: () => undefined,
  errorMessage: (e: { message?: string } | null) => e?.message ?? null,
}))

const { default: SignIn } = await import('../src/routes/auth/sign-in')
const { default: Alternatives } = await import('../src/routes/auth/alternatives')
const { default: EmailCode } = await import('../src/routes/auth/email-code')
const { default: ForgotPassword } = await import('../src/routes/auth/forgot-password')

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname}</output>
}
const renderAt = (route: string) =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/auth/sign-in" element={<SignIn />} />
        <Route path="/auth/alternatives" element={<Alternatives />} />
        <Route path="/auth/email-code" element={<EmailCode />} />
        <Route path="/auth/forgot-password" element={<ForgotPassword />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  config.emailCodes = true
  vi.clearAllMocks()
})

describe('login page', () => {
  it('shows and hides the password with the eye', async () => {
    const user = userEvent.setup()
    renderAt('/auth/sign-in')
    const password = screen.getByLabelText('Password') as HTMLInputElement
    expect(password.type).toBe('password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password.type).toBe('text')
    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password.type).toBe('password')
    expect(auth.signInEmail).not.toHaveBeenCalled()
  })
})

describe('sign-in with an email code (Map, docs/plans/52 P3)', () => {
  it('from the login page: sends a code, sends it again, signs in with it, then goes where it was asked', async () => {
    const user = userEvent.setup()
    renderAt('/auth/sign-in?next=%2Fprofile')
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    await user.click(screen.getByRole('link', { name: 'Login with email code' }))
    await user.type(screen.getByLabelText('Email'), 'Ann@Example.com ')
    expect(screen.queryByText("Email didn't arrive?")).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Send email code' }))
    expect(auth.sendVerificationOtp).toHaveBeenCalledWith({ email: 'ann@example.com', type: 'sign-in', fetchOptions: undefined })

    expect(screen.getByText(/we sent it a 6-digit code/)).toBeTruthy()
    expect(screen.getByText("Email didn't arrive?")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send code again' }))
    expect(auth.sendVerificationOtp).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status').textContent).toContain('Sent.')

    await user.type(screen.getByLabelText('Digit 1 of 6'), '123456')
    await user.click(screen.getByRole('button', { name: 'Login' }))
    expect(auth.signInEmailOtp).toHaveBeenCalledWith({ email: 'ann@example.com', otp: '123456' })
    expect(auth.refetch).toHaveBeenCalled()
    // (after the light has flowed through the digits once: features/auth/codeFlow.ts)
    expect((await screen.findByTestId('where', {}, { timeout: 3000 })).textContent).toBe('/profile')
  })

  it('shows the error of a wrong code and stays; the arrow goes back to the email, then to the alternatives', async () => {
    auth.signInEmailOtp.mockResolvedValueOnce({ data: null, error: { code: 'INVALID_OTP', message: 'Wrong code. Check it, or send a new one.' } } as never)
    const user = userEvent.setup()
    renderAt('/auth/email-code')
    await user.type(screen.getByLabelText('Email'), 'ann@example.com')
    await user.click(screen.getByRole('button', { name: 'Send email code' }))
    // pasted, from any box; Backspace in an emptied box goes on to the one before it
    const digit = (n: number) => screen.getByLabelText(`Digit ${n} of 6`) as HTMLInputElement
    await user.click(digit(3))
    await user.paste('000 009')
    expect([1, 2, 3, 4, 5, 6].map((n) => digit(n).value).join('')).toBe('000009')
    await user.click(digit(6))
    await user.keyboard('{Backspace}{Backspace}')
    expect(document.activeElement).toBe(digit(5))
    expect((screen.getByRole('button', { name: 'Login' }) as HTMLButtonElement).disabled).toBe(true)
    await user.keyboard('00')
    await user.click(screen.getByRole('button', { name: 'Login' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong code')
    expect(screen.queryByTestId('where')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('ann@example.com')
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.getByRole('heading', { name: 'Alternatives' })).toBeTruthy()
  })

  it('has no code sign-in when the server has EMAIL_CODES off; the other alternatives stay', () => {
    config.emailCodes = false
    renderAt('/auth/alternatives')
    expect(screen.queryByRole('link', { name: 'Login with email code' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Reset password' })).toBeTruthy()
  })
})

describe('reset password', () => {
  it('emails the link, and again when it did not arrive', async () => {
    const user = userEvent.setup()
    renderAt('/auth/forgot-password')
    await user.type(screen.getByLabelText('Email'), 'ann@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(screen.getByText(/we sent it a link/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send link again' }))
    expect(auth.requestPasswordReset).toHaveBeenCalledTimes(2)
  })
})
