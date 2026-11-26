import { mkdirSync } from 'node:fs'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests run inside a local Workers runtime (workerd) with a local, throw-away D1.
// They never touch the remote database or the internet.
export default defineConfig(async () => {
  mkdirSync('../web/dist', { recursive: true }) // wrangler.jsonc's assets folder must exist
  const migrations = await readD1Migrations('./drizzle')
  // TEST-ONLY example tables for the CRUD system (never applied by a deploy)
  const fixtureMigrations = await readD1Migrations('./test/fixtures/drizzle')
  return {
    plugins: [
      cloudflareTest({
        main: './src/index.ts',
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
            BETTER_AUTH_URL: 'http://localhost:8787',
            ADMIN_EMAILS: 'boss@example.com',
            PASSWORD_BREACH_CHECK: 'off', // the leaked-password service needs internet
            // ON in tests, so the security-log tests can check it (the deploy default is false in
            // wrangler.jsonc; test/security-log-off.test.ts checks that default and the off mode)
            SECURITY_LOG: 'true',
            // Optional features OFF, whatever a local .dev.vars says (empty = not set).
            // test/email.test.ts switches email + Turnstile on for its own auth instance
            RESEND_API_KEY: '',
            EMAIL_FROM: '',
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            TURNSTILE_SITE_KEY: '',
            TURNSTILE_SECRET_KEY: '',
            CF_ZONE_ID: '',
            CF_PURGE_TOKEN: '',
            TEST_MIGRATIONS: migrations,
            TEST_FIXTURE_MIGRATIONS: fixtureMigrations,
          },
          // uploads ON in tests (a local bucket); the deploy default is off (no FILES in wrangler.jsonc)
          r2Buckets: ['FILES'],
        },
      }),
    ],
    test: { setupFiles: ['./test/setup.ts'] },
  }
})
