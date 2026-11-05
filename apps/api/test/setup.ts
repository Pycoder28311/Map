import { applyD1Migrations, env } from 'cloudflare:test'

// Every test file starts with the real migrations applied to its own empty local D1
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
// then the CRUD example tables (test-only), recorded in their own migrations table
await applyD1Migrations(env.DB, env.TEST_FIXTURE_MIGRATIONS, 'd1_test_fixture_migrations')
