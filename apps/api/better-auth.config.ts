// Used ONLY by the Better Auth CLI to generate src/db/auth-schema.ts (never at runtime).
// Keep `emailAndPassword` and `plugins` in sync with src/auth.ts: they decide the auth tables.
// Regenerate: npm run auth:generate   then: npm run db:generate
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'

export const auth = betterAuth({
  database: drizzleAdapter({} as never, { provider: 'sqlite' }),
  emailAndPassword: { enabled: true },
})
