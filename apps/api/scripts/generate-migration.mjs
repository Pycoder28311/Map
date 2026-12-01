// npm run db:generate (and db:generate:test): runs drizzle-kit generate, then makes every CRUD table
// (made with table() / junction() in lib/crud/table.ts) a WITHOUT ROWID table in the NEW migration.
//
// Why: a CRUD table's primary key is a text id (or the two ids of a junction). A normal SQLite
// table keeps a hidden number (rowid) plus a separate index for that key; WITHOUT ROWID stores the
// rows in key order, so that index disappears: one write less on every insert and delete.
// Drizzle can't declare it, so it is added here. Only the migration this run created is touched (applied
// ones never change), it is idempotent, and test/crud/without-rowid.test.ts fails if a table misses it.
//
// Usage: node scripts/generate-migration.mjs <drizzle config> [drizzle-kit generate options…]
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [config = 'drizzle.config.ts', ...args] = process.argv.slice(2)
const configText = readFileSync(config, 'utf8')
const out = /out:\s*'([^']+)'/.exec(configText)?.[1]
const schema = /schema:\s*'([^']+)'/.exec(configText)?.[1]
if (!out || !schema) throw new Error(`${config}: no out / schema`)

const migrations = () => (existsSync(out) ? readdirSync(out) : []).filter((f) => /^\d{4}_.*\.sql$/.test(f))
const before = new Set(migrations())
execFileSync('npx', ['drizzle-kit', 'generate', '--config', config, ...args], { stdio: 'inherit' })

// the CRUD tables: every table('name', …) / junction('name', …) / rights('name') in the schema file
const crud = new Set([...readFileSync(schema, 'utf8').matchAll(/\b(?:table|junction|rights)\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]))

// only a file this run created: applied migrations never change
const newest = migrations().find((f) => !before.has(f))
if (!newest) process.exit(0)
const file = join(out, newest)
const sql = readFileSync(file, 'utf8')
// drizzle writes "CREATE TABLE `name` (\n…\n);" — also "`__new_name`" when it rebuilds a table
const changed = sql.replace(/CREATE TABLE `(?:__new_)?([a-z0-9_]+)` \(([\s\S]*?)\n\);/g, (stmt, name) =>
  crud.has(name) ? stmt.replace(/\n\);$/, '\n) WITHOUT ROWID;') : stmt,
)
if (changed !== sql) {
  writeFileSync(file, changed)
  console.log(`${newest}: CRUD tables made WITHOUT ROWID`)
}
