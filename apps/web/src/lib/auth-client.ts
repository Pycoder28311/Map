import { passkeyClient } from '@better-auth/passkey/client'
import { adminClient, emailOTPClient, inferAdditionalFields } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { SITE_URL } from '../config'
import { isDesktop } from './platform'
import { clearToken, getToken, saveToken } from './session-token'
import { texts } from './texts'

// BackendFormat's auth client (docs/plans/52) with Map's two additions: the email code (emailOTP) and the desktop app.
// Only the CLIENT part of Better Auth runs in the browser — never import apps/api's auth config here.
//
// WEBSITE: its own origin + /api/auth (dev: the Vite proxy to the API; production: the Worker serves this site). The session is an
// HttpOnly cookie handled by the browser.
//
// DESKTOP (Tauri): pages run at tauri://localhost, so calls go to SITE_URL directly and the session is a bearer token: read from the
// `set-auth-token` response header after signing in, kept in the app's store (session-token.ts), sent as `Authorization: Bearer …`
// on every call, removed on sign-out.
export const authClient = createAuthClient({
  baseURL: isDesktop ? SITE_URL : window.location.origin,
  basePath: '/api/auth',
  plugins: [
    adminClient(),
    passkeyClient(),
    emailOTPClient(),
    // the session's extra field (apps/api auth/options.ts): true only after a passkey sign-in
    inferAdditionalFields({ session: { strongAuth: { type: 'boolean', required: false, input: false } } }),
  ],
  ...(isDesktop && {
    fetchOptions: {
      credentials: 'omit' as const, // no cookies: the token is the session
      auth: { type: 'Bearer' as const, token: getToken },
      onResponse: async ({ request, response }) => {
        const token = response.headers.get('set-auth-token')
        if (token) await saveToken(token)
        if (request.url.toString().includes('/sign-out')) await clearToken()
      },
    },
  }),
})

export const { useSession, signIn, signUp, signOut } = authClient

/** Header Better Auth's captcha plugin reads (only sent when Turnstile is on) */
export const captchaHeaders = (token: string | null) => (token ? { headers: { 'x-captcha-response': token } } : undefined)

/** A readable message for an error from Better Auth or the API ({ code, message }) */
export function errorMessage(error: { code?: string; message?: string; status?: number } | null | undefined) {
  if (!error) return null
  if (error.status === 429) return texts.errors.byCode.TOO_MANY_REQUESTS!
  // the text for its code (lib/texts.ts); the server's English message only for a code not listed
  return (error.code && texts.errors.byCode[error.code]) || error.message || texts.errors.generic
}
