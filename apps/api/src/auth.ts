import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { getDb } from './db'
import * as schema from './db/schema'
import type { Bindings } from './env'

// A Worker gets its bindings per request, so the auth instance is created per request too.
// When you add plugins or sign-in methods here, mirror them in better-auth.config.ts and run
// `npm run auth:generate` + `npm run db:generate` so the tables match.
export const createAuth = (env: Bindings) =>
  betterAuth({
    database: drizzleAdapter(getDb(env), { provider: 'sqlite', schema }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    emailAndPassword: { enabled: true },
    session: {
      // Keeps a signed copy of the session in a cookie for 5 minutes: fewer D1 reads
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
  })

export type Auth = ReturnType<typeof createAuth>
export type SessionUser = Auth['$Infer']['Session']['user']
export type Session = Auth['$Infer']['Session']['session']
