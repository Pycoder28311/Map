// Used ONLY by the Better Auth CLI to generate src/db/auth-schema.ts (never at runtime).
// It reads the same options as the Worker (src/auth/options.ts), with every feature switched on,
// so the generated tables always match. Regenerate: npm run auth:generate, then npm run db:generate
import { betterAuth } from 'better-auth'
import { authOptions } from './src/auth/options'

export const auth = betterAuth(
  authOptions({
    config: {
      appName: 'schema',
      baseURL: 'http://localhost:8787',
      origin: 'http://localhost:8787',
      isDev: true,
      email: { from: 'schema@example.com', apiKey: 'schema' },
      google: { clientId: 'schema', clientSecret: 'schema' },
      turnstile: { siteKey: 'schema', secretKey: 'schema' },
      adminEmails: [],
      breachCheck: false,
      securityLog: true,
      emailVerification: true,
      uploads: false,
      filesUrl: null,
      purge: null,
      // every plugin on, so the generated tables match whatever a site switches on
      webOrigins: [],
      emailCodes: true,
      bearerTokens: true,
      // Map's own settings (lib/config.ts)
      appScheme: undefined,
      trustedOrigins: [],
      imagesFolder: '',
      imagesUrl: 'http://localhost:8787/images',
      readOnly: false,
    },
    db: {} as never,
    background: () => {},
  }),
)
