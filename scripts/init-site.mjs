// npm run init-site -- --name my-site [--app-name "My Site"] [--create-db | --database-id <id>]
//
// Run once in a fresh copy of this template. It gives the copy its own Cloudflare identity in
// apps/api/wrangler.jsonc, so it never touches another site's Worker, database or rate limits:
//  - Worker name: <name>                       (root package.json too)
//  - D1 database: <name>-db, and its id         (--create-db makes it with wrangler; or paste one)
//  - rate-limit namespace ids: 4 new random ones (must be unique in the Cloudflare account)
//  - APP_NAME: the name shown on the pages and in emails
// Without --create-db / --database-id the id becomes a placeholder: deploys fail until it is set
// (never the template's own database). Each option can also be run alone later.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'

const WRANGLER = new URL('../apps/api/wrangler.jsonc', import.meta.url)
const PACKAGE = new URL('../package.json', import.meta.url)
const PLACEHOLDER = 'SET-WITH-npm-run-init-site'

function option(flag) {
  const i = process.argv.indexOf(flag)
  if (i === -1) return undefined
  const value = process.argv[i + 1]
  if (!value || value.startsWith('--')) fail(`${flag} needs a value`)
  return value
}
function fail(message) {
  console.error(`init-site: ${message}`)
  process.exit(1)
}

const name = option('--name')
const appName = option('--app-name')
let databaseId = option('--database-id')
const createDb = process.argv.includes('--create-db')
if (!name && !appName && !databaseId && !createDb) {
  fail('usage: npm run init-site -- --name my-site [--app-name "My Site"] [--create-db | --database-id <id>]')
}
if (name && !/^[a-z0-9](?:[a-z0-9-]{0,52}[a-z0-9])?$/.test(name)) fail('--name: lowercase letters, digits and hyphens (a Worker name)')
if (databaseId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(databaseId)) fail('--database-id: a D1 id (uuid)')
if (databaseId && createDb) fail('use --create-db or --database-id, not both')

let text = readFileSync(WRANGLER, 'utf8')
/** Replaces the value of "key": "…" (the n-th one, or every one with all = true) */
function setValue(key, value, { all = false } = {}) {
  const re = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`, all ? 'g' : '')
  if (!re.test(text)) fail(`"${key}" not found in apps/api/wrangler.jsonc`)
  text = text.replace(re, `$1${JSON.stringify(value)}`)
}

const current = (key) => new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`).exec(text)?.[1]

if (name) {
  setValue('name', name)
  setValue('database_name', `${name}-db`)
  if (!databaseId && !createDb) setValue('database_id', PLACEHOLDER)
  // 4 new consecutive namespace ids, far from the template's 2001–2004
  const base = randomInt(10_000, 900_000)
  let n = 0
  text = text.replace(/("namespace_id"\s*:\s*)"\d+"/g, (_, head) => `${head}"${base + n++}"`)
  const pkg = JSON.parse(readFileSync(PACKAGE, 'utf8'))
  pkg.name = name
  writeFileSync(PACKAGE, JSON.stringify(pkg, null, 2) + '\n')
  console.log(`✔ Worker "${name}", database "${name}-db", rate-limit ids ${base}–${base + n - 1}`)
}
if (appName) {
  setValue('APP_NAME', appName)
  console.log(`✔ APP_NAME "${appName}"`)
}
if (createDb) {
  const dbName = current('database_name')
  console.log(`Creating the D1 database "${dbName}" (wrangler may ask you to log in)…`)
  const out = execFileSync('npx', ['wrangler', 'd1', 'create', dbName], { cwd: new URL('../apps/api/', import.meta.url), encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] })
  databaseId = /"?database_id"?\s*[:=]\s*"([0-9a-f-]{36})"/.exec(out)?.[1]
  if (!databaseId) fail(`couldn't read the new database's id. Run again with --database-id <id> from:\n${out}`)
}
if (databaseId) {
  setValue('database_id', databaseId)
  console.log(`✔ database_id ${databaseId}`)
}
writeFileSync(WRANGLER, text)

if (current('database_id') === PLACEHOLDER) {
  console.log(`\nNext: create the database and save its id:\n  npm run init-site -- --create-db`)
}
console.log('\nThen set up Cloudflare (Workers Builds, variables and secrets): README.md → "Start a new site"')
