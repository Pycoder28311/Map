import { defineConfig } from 'drizzle-kit'

// Map's database (map-db, its v2 tables: docs/plans/49): `npm run db:generate` writes a migration to ./drizzle-v2 after a change to the schema.
// ./drizzle is the old database's history (map-db), kept for the move's rehearsal (src/migrate-v2) until the switch-over is done
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle-v2',
})
