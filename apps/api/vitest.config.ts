import { mkdirSync } from 'node:fs'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests in a local Workers runtime (workerd) with a local, throw-away D1: BackendFormat's CRUD tests (test/crud) and Map's resources
// (test/map). They never touch the remote database or the internet. Map's other tests run in Node: vitest.node.config.ts.
// BackendFormat's other tests (test/*.test.ts: auth, emails, uploads) expect a site without email, which Map always has: they come back
// with the plans that adopt those parts (docs/plans/50 uploads, 52 auth pages)
export default defineConfig(async () => {
  mkdirSync('../web/dist', { recursive: true }) // wrangler.jsonc's assets folder must exist
  // Map's database (map-db, v2 tables)
  const migrations = await readD1Migrations('./drizzle-v2')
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
            // ON in tests, so the security-log tests can check it (test/security-log-off.test.ts checks the off mode)
            SECURITY_LOG: 'true',
            // Map's deploy turns these on (wrangler.jsonc); off here like BackendFormat's defaults, so a test account signs up and
            // in with a password alone (test/email-verification.test.ts and test/switches.test.ts turn them on for their own app)
            EMAIL_VERIFICATION: 'false',
            EMAIL_CODES: 'false',
            BEARER_TOKENS: 'false',
            WEB_ORIGINS: '',
            // Map requires email (src/lib/env.ts). With the switches above off, nothing here sends one
            RESEND_API_KEY: 're_test_never_used',
            EMAIL_FROM: 'test@example.com',
            // Optional features OFF, whatever a local .dev.vars says (empty = not set)
            GOOGLE_CLIENT_ID: '',
            GOOGLE_CLIENT_SECRET: '',
            TURNSTILE_SITE_KEY: '',
            TURNSTILE_SECRET_KEY: '',
            CF_ZONE_ID: '',
            CF_PURGE_TOKEN: '',
            TEST_MIGRATIONS: migrations,
            TEST_FIXTURE_MIGRATIONS: fixtureMigrations,
          },
          // uploads ON in tests (a local bucket), and Map's board files
          r2Buckets: ['FILES', 'BOARDS'],
        },
      }),
    ],
    test: { include: ['test/crud/**/*.test.ts', 'test/map/**/*.test.ts', 'test/files.test.ts'], setupFiles: ['./test/setup.ts'] },
  }
})
