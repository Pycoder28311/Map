import { mkdirSync } from 'node:fs'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests run inside a local Workers runtime (workerd) with a local, throw-away D1.
// They never touch the remote database or the internet.
export default defineConfig(async () => {
  mkdirSync('../web/dist', { recursive: true }) // wrangler.jsonc's assets folder must exist
  const migrations = await readD1Migrations('./drizzle')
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
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: { setupFiles: ['./test/setup.ts'] },
  }
})
