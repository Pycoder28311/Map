import { passkeyClient } from '@better-auth/passkey/client'
import { adminClient, inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { texts } from './texts'

// Talks to /api/auth/* on the same origin (Vite proxies it in dev, the Worker serves it in production).
// Only the CLIENT part of Better Auth runs in the browser — never import apps/api's auth config here
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: '/api/auth',
  plugins: [
    adminClient(),
    passkeyClient(),
    // the session's extra field (apps/api auth/options.ts): true only after a passkey sign-in
    inferAdditionalFields({ session: { strongAuth: { type: 'boolean', required: false, input: false } } }),
  ],
})

export const { useSession, signIn, signUp, signOut } = authClient

/** Header Better Auth's captcha plugin reads (only sent when Turnstile is on) */
export const captchaHeaders = (token: string | null) =>
  token ? { headers: { 'x-captcha-response': token } } : undefined

/** A readable message for an error from Better Auth or the API ({ code, message }) */
export function errorMessage(error: { code?: string; message?: string; status?: number } | null | undefined) {
  if (!error) return null
  if (error.status === 429) return texts.errors.byCode.TOO_MANY_REQUESTS!
  // the text for its code (lib/texts.ts); the server's English message only for a code not listed
  return (error.code && texts.errors.byCode[error.code]) || error.message || texts.errors.generic
}
