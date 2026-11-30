import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser'
import { authClient, captchaHeaders } from './auth-client'
import type { Result } from './use-action'
import { texts } from './texts'

type ApiError = NonNullable<Result['error']>

/** Cancelled / unsupported prompts as the same { code, message } errors the API returns */
function deviceError(e: unknown): Result {
  if (e instanceof WebAuthnError) {
    if (e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return fail(texts.passkeyDevice.alreadyRegistered)
    if (e.code === 'ERROR_CEREMONY_ABORTED') return fail(texts.passkeyDevice.cancelled)
  }
  if (e instanceof Error && e.name === 'NotAllowedError') return fail(texts.passkeyDevice.cancelledOrTimedOut)
  return fail(texts.passkeyDevice.unsupported)
}
const fail = (message: string): Result => ({ error: { message } as ApiError })

/**
 * Adds a passkey to the signed-in account. The same two steps as Better Auth's client, plus the
 * account password in the BODY of the saving request (the server asks for it unless this session
 * was a passkey sign-in; Google-only accounts have none).
 */
export async function addPasskey({ name, password }: { name?: string; password?: string }): Promise<Result> {
  const options = await authClient.$fetch<Parameters<typeof startRegistration>[0]['optionsJSON']>(
    '/passkey/generate-register-options',
    { method: 'GET', query: name ? { name } : {} },
  )
  if (options.error || !options.data) return { error: options.error as ApiError }
  let response: Awaited<ReturnType<typeof startRegistration>>
  try {
    response = await startRegistration({ optionsJSON: options.data })
  } catch (e) {
    return deviceError(e)
  }
  const { clientExtensionResults: _ignored, ...body } = response
  const saved = await authClient.$fetch('/passkey/verify-registration', {
    method: 'POST',
    body: { response: body, name, ...(password ? { password } : {}) },
  })
  return { error: (saved.error as ApiError | null) ?? null }
}

/** Removes one passkey (password in the body, as for adding) */
export async function removePasskey({ id, password }: { id: string; password?: string }): Promise<Result> {
  const res = await authClient.$fetch('/passkey/delete-passkey', {
    method: 'POST',
    body: { id, ...(password ? { password } : {}) },
  })
  return { error: (res.error as ApiError | null) ?? null }
}

/**
 * Signs in with a passkey (the device shows its own account picker). The same two steps as Better
 * Auth's client, plus the Turnstile token on the first one: asking for a challenge stores it in D1,
 * so the server only does it for visitors who solved Turnstile (when its keys are set).
 */
export async function signInWithPasskey(captchaToken: string | null): Promise<Result> {
  const options = await authClient.$fetch<Parameters<typeof startAuthentication>[0]['optionsJSON']>(
    '/passkey/generate-authenticate-options',
    { method: 'GET', ...captchaHeaders(captchaToken) },
  )
  if (options.error || !options.data) return { error: options.error as ApiError }
  let response: Awaited<ReturnType<typeof startAuthentication>>
  try {
    response = await startAuthentication({ optionsJSON: options.data })
  } catch (e) {
    return deviceError(e)
  }
  const { clientExtensionResults: _ignored, ...body } = response
  const res = await authClient.$fetch('/passkey/verify-authentication', { method: 'POST', body: { response: body } })
  authClient.$store.notify('$sessionSignal') // the session changed: useSession() reloads it
  return { error: (res.error as ApiError | null) ?? null }
}
