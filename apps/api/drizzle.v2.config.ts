import { defineConfig } from 'drizzle-kit'

// Map's database v2 (docs/plans/48): `npm run db:generate:v2` writes its migrations to ./drizzle-v2. Plan 49 makes it the only one
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.v2.ts',
  out: './drizzle-v2',
})
