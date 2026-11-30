import { defineConfig } from 'drizzle-kit'

// TEST-ONLY: migrations for the CRUD example tables in test/fixtures/schema.ts.
// They are applied only to the throw-away test database (vitest), never by a deploy.
// Regenerate after changing the fixtures: npm run db:generate:test
export default defineConfig({
  dialect: 'sqlite',
  schema: './test/fixtures/schema.ts',
  out: './test/fixtures/drizzle',
})
