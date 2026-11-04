import { createAuthClient } from 'better-auth/react'

// Talks to /api/auth/* on the same origin (Vite proxies it in dev, the Worker serves it in production).
// Only the CLIENT part of Better Auth runs in the browser — never import apps/api's auth config here
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: '/api/auth',
})

export const { useSession, signIn, signUp, signOut } = authClient
