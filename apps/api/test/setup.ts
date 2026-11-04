import { applyD1Migrations, env } from 'cloudflare:test'

// Every test file starts with the real migrations applied to its own empty local D1
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
