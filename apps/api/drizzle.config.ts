import { defineConfig } from 'drizzle-kit'

// `npm run db:generate` writes SQL migrations to ./drizzle from the schema;
// `npm run db:migrate:local` / `db:migrate:remote` applies them to D1 through wrangler
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
})
