// Map's move to database v2 (docs/plans/48): from an export of today's `map-db` to the v2 tables (put in place in `map-db`, docs/plans/54), on your computer.
// Nothing here talks to Cloudflare: it reads files and writes files, and the commands that read or write R2 are written into shell
// scripts that you read and run yourself (docs/plans/54 says when).
//
//   1. npx wrangler d1 export map-db --remote --output=migration/old.sql        (keep it off git: migration/ is ignored)
//   2. npm run migrate:v2 -- plan  --out migration                              → migration/download.sh
//      sh migration/download.sh                                                   (board files and images → migration/old-files/)
//   3. npm run migrate:v2 -- build --out migration --site https://map.example.com --images-url https://images.example.com
//         --images-folder map [--files-url https://files.example.com]           → migration/v2/*.sql, migration/new-files/,
//                                                                                   migration/upload.sh, migration/report.md
//      The build checks itself: it loads the result into a fresh copy of v2's schema (drizzle-v2/) and fails on a broken reference.
//   4. Into a NEW database: npx wrangler d1 migrations apply <db> --remote, then each migration/v2/*.sql in order with
//      npx wrangler d1 execute <db> --remote --file=<part>, then sh migration/upload.sh. Map did it IN PLACE in map-db
//      (docs/plans/54 §5): the old tables dropped first (migration/drop-old.sql), then the same steps
//
// A rehearsal on real data: `plan` WITHOUT `--local` (download.sh reads the real buckets: reads only), `build` WITH `--local`
// (upload.sh writes the local buckets), then load migration/v2 into a local D1 and run `wrangler dev` on it.
// What the build rewrites, and why: src/migrate-v2/rewrite.ts. Never deletes anything: the old database and files stay as they are.
import { fileKey } from '@backendformat/shared'
import { decodeBoard, encodeBoard } from '@map/shared/board/boardCodec'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'
import { ID_TABLES, Rewriter, type IdTable } from '../src/migrate-v2/rewrite'

type Row = Record<string, unknown>

// ── Arguments ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const [command, ...rest] = process.argv.slice(2)
const arg = (name: string, fallback?: string) => {
  const at = rest.indexOf(`--${name}`)
  if (at === -1) return fallback
  return rest[at + 1]
}
const flag = (name: string) => rest.includes(`--${name}`)
const fail = (message: string): never => {
  console.error(`migrate-to-v2: ${message}`)
  process.exit(1)
}
if (command !== 'plan' && command !== 'build') fail('usage: migrate-to-v2 plan|build --out <dir> [options] (the head of this file)')
const out = arg('out') ?? fail('--out <dir> is needed')
const oldSql = arg('old', join(out, 'old.sql'))!
const local = flag('local')
const BOARDS_BUCKET = arg('boards-bucket', 'map-boards')!
const IMAGES_BUCKET = arg('images-bucket', 'growme-images')!
const FILES_BUCKET = arg('files-bucket', 'map-files')!
const oldFiles = join(out, 'old-files')
const newFiles = join(out, 'new-files')
const r2 = local ? '--local' : '--remote'

// ── The old database, from its export ───────────────────────────────────────────────────────────────────────────────────────────

if (!existsSync(oldSql)) fail(`${oldSql} not found (step 1 in the head of this file)`)
const old = new DatabaseSync(':memory:')
// only read here: an export lists its tables in any order, so its foreign keys are not checked while it loads
old.exec('PRAGMA foreign_keys = OFF')
old.exec(readFileSync(oldSql, 'utf8'))
const all = (sql: string, ...params: (string | number | null)[]) => old.prepare(sql).all(...params) as Row[]
const hasTable = (name: string) => all(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`, name).length > 0
const rowsOf = (table: string) => (hasTable(table) ? all(`SELECT * FROM "${table}" ORDER BY rowid`) : [])

/** Where a file is kept on this computer: its key, with every character that is not safe in a path replaced */
const localPath = (dir: string, bucket: string, key: string) => join(dir, bucket, key.replace(/[^\w./-]/g, '_'))
const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

if (command === 'plan') {
  const lines = ['#!/bin/sh', '# Written by scripts/migrate-to-v2.ts plan: copies the files the build reads. Read it before running it.', 'set -e']
  for (const m of rowsOf('maps')) {
    if (!m.file_key) continue
    const to = localPath(oldFiles, BOARDS_BUCKET, String(m.file_key))
    lines.push(`mkdir -p ${sh(dirname(to))}`, `npx wrangler r2 object get ${sh(`${BOARDS_BUCKET}/${m.file_key}`)} --file ${sh(to)} ${r2}`)
  }
  for (const i of rowsOf('images')) {
    const to = localPath(oldFiles, IMAGES_BUCKET, String(i.key))
    lines.push(`mkdir -p ${sh(dirname(to))}`, `npx wrangler r2 object get ${sh(`${IMAGES_BUCKET}/${i.key}`)} --file ${sh(to)} ${r2}`)
  }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'download.sh'), lines.join('\n') + '\n')
  console.log(`${join(out, 'download.sh')}: ${(lines.length - 3) / 2} files to copy. Read it, then run it: sh ${join(out, 'download.sh')}`)
  process.exit(0)
}

// ── build ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const site = (arg('site') ?? fail('--site <the site address, e.g. https://map.example.com> is needed')).replace(/\/+$/, '')
const imagesUrl = (arg('images-url') ?? fail('--images-url <IMAGES_URL> is needed')).replace(/\/+$/, '')
const imagesFolder = (arg('images-folder', '') ?? '').replace(/^\/+|\/+$/g, '')
// the files' address in v2: FILES_PUBLIC_URL, or the Worker's own route (lib/config.ts filesUrl)
const filesUrl = (arg('files-url') ?? `${site}/api/files`).replace(/\/+$/, '')
const started = Date.now()

// New ids, and the legacy_id rows that keep the old ones
const ids = Object.fromEntries(ID_TABLES.map((t) => [t, new Map<number, string>()])) as Record<IdTable, Map<number, string>>
const OWNER_COLUMN: Record<IdTable, string> = {
  projects: 'user_id',
  notes: 'user_id',
  folders: 'user_id',
  articles: 'user_id',
  maps: 'user_id',
  layouts: 'user_id',
  images: 'user_id',
  object_rights: 'user_id',
  follows: 'follower_id',
  invitations: 'sender_id',
  messages: 'user_id',
  message_replies: 'user_id',
  comments: 'user_id',
}
const legacy: Row[] = []
const oldRows = Object.fromEntries(ID_TABLES.map((t) => [t, rowsOf(t)])) as Record<IdTable, Row[]>
for (const table of ID_TABLES) {
  for (const row of oldRows[table]) {
    const id = randomUUID()
    ids[table].set(Number(row.id), id)
    legacy.push({ table, old_id: Number(row.id), new_id: id, user_id: row[OWNER_COLUMN[table]] ?? null })
  }
}

// Images → BackendFormat files: a new id, the key fileKey(id, type), and the new address
const images = new Map<string, string>()
const fileRows: Row[] = []
const copies: { from: string; bucket: string; key: string; contentType: string }[] = []
for (const i of oldRows.images) {
  const id = ids.images.get(Number(i.id))!
  const contentType = String(i.content_type)
  const key = fileKey(id, contentType)
  images.set(`${imagesUrl}/${i.key}`, `${filesUrl}/${key}`)
  fileRows.push({ id, user_id: i.user_id, kind: 'image', content_type: contentType, size: i.size, name: String(i.key).split('/').pop(), created_at: ms(i.created_at) })
  copies.push({ from: localPath(oldFiles, IMAGES_BUCKET, String(i.key)), bucket: FILES_BUCKET, key, contentType })
}

const rw = new Rewriter({
  ids,
  images,
  oldImagesBase: `${imagesUrl}/${imagesFolder ? `${imagesFolder}/` : ''}img/`,
  newImagesBase: `${filesUrl}/`,
  siteOrigins: [new URL(site).origin],
})

/** Old dates are whole seconds (Drizzle's `timestamp`); v2's are milliseconds (BackendFormat's createdAt / updatedAt) */
function ms(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v) * 1000
}
const bool = (v: unknown) => (Number(v) ? 1 : 0)
const newId = (table: IdTable, v: unknown, where: string) => rw.id(table, v as number | null, where)
const PARENT_TABLE: Record<string, IdTable> = { project: 'projects', folder: 'folders' }
/** The old parent pair (`object_type` 'project' | 'folder', `object_id`) as v2's two foreign keys */
function parent(row: Row, where: string) {
  const type = row.object_type as string | null
  if (!type) return { project_id: null, folder_id: null }
  const table = PARENT_TABLE[type]
  if (!table) {
    rw.issues.push({ where, what: `parent of type ${type}: not understood, cleared` })
    return { project_id: null, folder_id: null }
  }
  const id = newId(table, row.object_id, `${where} parent`)
  return { project_id: table === 'projects' ? id : null, folder_id: table === 'folders' ? id : null }
}
/** What every object row has (owner, dates, Trash, order, sharing) */
function objectBase(table: IdTable, row: Row) {
  return {
    id: ids[table].get(Number(row.id))!,
    user_id: row.user_id,
    created_at: ms(row.created_at),
    updated_at: ms(row.updated_at),
    archived: bool(row.archived),
    ...('visibility' in row ? { visibility: row.visibility, version: row.version, edited_by: row.edited_by } : {}),
    ...('pinned' in row ? { pinned: bool(row.pinned) } : {}),
    ...('position' in row ? { position: row.position } : {}),
  }
}
const html = (v: unknown, where: string) => rw.html(String(v ?? ''), where)
const jsonText = (v: unknown, where: string) => JSON.stringify(rw.json(JSON.parse(String(v)), where))

const v2: Record<string, Row[]> = {}
// Better Auth's tables and the security log: copied as they are
for (const t of ['user', 'account', 'session', 'verification', 'passkey', 'auth_event']) v2[t] = rowsOf(t)

v2.projects = oldRows.projects.map((r) => ({ ...objectBase('projects', r), title: r.title, content: html(r.content, `projects ${r.id}`), preview: r.preview }))
// folders: a parent folder before its children (the foreign key is checked as each row is written)
v2.folders = oldRows.folders.map((r) => ({ ...objectBase('folders', r), title: r.title, description: r.description, ...parent(r, `folders ${r.id}`) }))
v2.folders = parentsFirst(v2.folders, 'folder_id')
v2.articles = oldRows.articles.map((r) => ({
  ...objectBase('articles', r),
  title: r.title,
  content: html(r.content, `articles ${r.id}`),
  preview: r.preview,
  infobox: jsonText(r.infobox, `articles ${r.id} infobox`),
  autolinkers: jsonText(r.autolinkers, `articles ${r.id} autolinkers`),
  ...parent(r, `articles ${r.id}`),
}))

// maps: each board file decoded, rewritten, written as version 3 under a new key
const boardsWritten: { key: string; path: string }[] = []
const boardIssues: string[] = []
v2.maps = oldRows.maps.map((r) => {
  const where = `maps ${r.id}`
  const id = ids.maps.get(Number(r.id))!
  let fileKeyV2: string | null = null
  let fileSize = 0
  if (r.file_key) {
    const from = localPath(oldFiles, BOARDS_BUCKET, String(r.file_key))
    if (!existsSync(from)) boardIssues.push(`${where}: its file ${r.file_key} was not downloaded (download.sh): the map is empty in v2`)
    else {
      const board = rw.board(decodeBoard(new Uint8Array(brotliDecompressSync(readFileSync(from)))), where)
      const bytes = brotliCompressSync(encodeBoard(board, 3), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
      // the board must read back exactly as rewritten
      if (JSON.stringify(decodeBoard(new Uint8Array(brotliDecompressSync(bytes)))) !== JSON.stringify(board)) fail(`${where}: the rewritten board does not read back`)
      fileKeyV2 = `boards/${randomUUID()}.bin`
      fileSize = bytes.length
      const path = join(newFiles, BOARDS_BUCKET, fileKeyV2)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, bytes)
      boardsWritten.push({ key: fileKeyV2, path })
    }
  }
  const branchOf = Number(r.branch_of) ? newId('maps', r.branch_of, `${where} branch_of`) : null
  return {
    ...objectBase('maps', r),
    title: r.title,
    branch_of: branchOf ?? '',
    file_key: fileKeyV2,
    file_version: fileKeyV2 ? r.file_version : 0,
    file_size: fileSize,
    saved_at: fileKeyV2 ? ms(r.saved_at) : null,
    // no foreign key: a map branched from one that is gone keeps no link
    forked_from: r.forked_from ? (ids.maps.get(Number(r.forked_from)) ?? null) : null,
    forked_version: r.forked_from && ids.maps.get(Number(r.forked_from)) ? r.forked_version : null,
  }
})

const ATTACH_TABLE: Record<string, IdTable> = { map: 'maps', article: 'articles' }
v2.notes = oldRows.notes.map((r) => {
  const where = `notes ${r.id}`
  const type = r.attached_type as string | null
  const table = type ? ATTACH_TABLE[type] : undefined
  if (type && !table) rw.issues.push({ where, what: `attached to a ${type}: not understood, cleared` })
  const attached = table ? newId(table, r.attached_id, `${where} attached`) : null
  return {
    ...objectBase('notes', r),
    title: r.title,
    content: html(r.content, where),
    preview: r.preview,
    ...parent(r, where),
    attached_map_id: table === 'maps' ? attached : null,
    attached_article_id: table === 'articles' ? attached : null,
    attached_node: table === 'maps' && attached ? r.attached_node : null,
  }
})
v2.layouts = oldRows.layouts.map((r) => {
  const where = `layouts ${r.id}`
  return {
    ...objectBase('layouts', r),
    template: r.template,
    split_x: r.split_x,
    split_y: r.split_y,
    split_x2: r.split_x2,
    split_y2: r.split_y2,
    panel_a: rw.panelKey(String(r.panel_a), where),
    panel_b: rw.panelKey(String(r.panel_b), where),
    panel_c: rw.panelKey(String(r.panel_c), where),
    panel_d: rw.panelKey(String(r.panel_d), where),
  }
})
v2.file = fileRows

const RIGHT_TABLES = new Set(['projects', 'notes', 'folders', 'articles', 'maps'])
v2.object_right = oldRows.object_rights.flatMap((r) => {
  const where = `object_rights ${r.id}`
  const rowId = RIGHT_TABLES.has(String(r.object_type)) ? newId(r.object_type as IdTable, r.object_id, where) : null
  // a right on a row that is gone gives nothing: not copied
  if (!rowId) return []
  return [{ id: ids.object_rights.get(Number(r.id)), resource: r.object_type, row_id: rowId, user_id: r.user_id, role: r.role, granted_by: r.granted_by, created_at: ms(r.created_at) }]
})
v2.follows = oldRows.follows.map((r) => ({ id: ids.follows.get(Number(r.id)), follower_id: r.follower_id, followee_id: r.followee_id, created_at: ms(r.created_at) }))
v2.invitations = oldRows.invitations.flatMap((r) => {
  const where = `invitations ${r.id}`
  const objectId = r.object_type ? newId(r.object_type as IdTable, r.object_id, where) : null
  if (r.object_type && !objectId) return []
  return [
    {
      id: ids.invitations.get(Number(r.id)),
      type: r.type,
      sender_id: r.sender_id,
      recipient_id: r.recipient_id,
      object_type: r.object_type,
      object_id: objectId,
      payload: r.payload,
      status: r.status,
      created_at: ms(r.created_at),
      answered_at: ms(r.answered_at),
    },
  ]
})
v2.messages = oldRows.messages.map((r) => ({
  id: ids.messages.get(Number(r.id)),
  article_id: newId('articles', r.article_id, `messages ${r.id}`),
  user_id: r.user_id,
  title: r.title,
  content: html(r.content, `messages ${r.id}`),
  done_by: r.done_by,
  done_at: ms(r.done_at),
  created_at: ms(r.created_at),
  updated_at: ms(r.updated_at),
}))
v2.message_replies = oldRows.message_replies.map((r) => ({
  id: ids.message_replies.get(Number(r.id)),
  message_id: newId('messages', r.message_id, `message_replies ${r.id}`),
  user_id: r.user_id,
  content: r.content,
  created_at: ms(r.created_at),
  updated_at: ms(r.updated_at),
}))
v2.comments = parentsFirst(
  oldRows.comments.map((r) => ({
    id: ids.comments.get(Number(r.id)),
    article_id: newId('articles', r.article_id, `comments ${r.id}`),
    user_id: r.user_id,
    parent_id: r.parent_id ? newId('comments', r.parent_id, `comments ${r.id} parent`) : null,
    depth: r.depth,
    content: r.content,
    reply_count: r.reply_count,
    created_at: ms(r.created_at),
    updated_at: ms(r.updated_at),
  })),
  'parent_id',
)
// (a row of the old database always has its article: a cascade foreign key. A null here would be a broken export: the check fails)
v2.legacy_id = legacy

/** Rows whose parent (a column pointing into the same table) is written before them */
function parentsFirst(rows: Row[], column: string): Row[] {
  const done = new Set<unknown>()
  const ordered: Row[] = []
  let left = rows
  while (left.length) {
    const next = left.filter((r) => !r[column] || done.has(r[column]) || !rows.some((p) => p.id === r[column]))
    if (!next.length) fail(`a cycle in ${column}`)
    for (const r of next) {
      ordered.push(r)
      done.add(r.id)
    }
    left = left.filter((r) => !done.has(r.id))
  }
  return ordered
}

// ── v2.sql, in parts D1 accepts ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Tables in foreign-key order */
const ORDER = [
  'user', 'account', 'session', 'verification', 'passkey', 'auth_event',
  'projects', 'folders', 'articles', 'maps', 'notes', 'layouts', 'file',
  'object_right', 'follows', 'invitations', 'messages', 'message_replies', 'comments', 'legacy_id',
]
// D1 refuses a statement over 100 KB: a long text is written as '' and then appended in pieces of at most 20,000 characters (≤ 80 KB)
const PIECE = 20_000
const STATEMENT_MAX = 90_000
const PART_MAX = 4_000_000
const literal = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number' || typeof v === 'bigint') return String(v)
  if (typeof v === 'boolean') return v ? '1' : '0'
  if (v instanceof Uint8Array) return `X'${Buffer.from(v).toString('hex')}'`
  return `'${String(v).replace(/'/g, "''")}'`
}
const q = (name: string) => `"${name}"`

const statements: string[] = []
for (const table of ORDER) {
  for (const row of v2[table] ?? []) {
    const cols = Object.keys(row)
    const values = cols.map((c) => literal(row[c]))
    const insert = `INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES (${values.join(', ')});`
    if (Buffer.byteLength(insert) <= STATEMENT_MAX) {
      statements.push(insert)
      continue
    }
    // the long texts go in afterwards, in pieces
    const long = cols.filter((c) => typeof row[c] === 'string' && Buffer.byteLength(String(row[c])) > PIECE)
    statements.push(`INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES (${cols.map((c) => (long.includes(c) ? "''" : literal(row[c]))).join(', ')});`)
    const pk = table === 'legacy_id' ? null : row.id
    if (pk === null) fail(`${table}: a row too long to write`)
    for (const c of long) {
      const text = String(row[c])
      for (let at = 0; at < text.length; at += PIECE) {
        statements.push(`UPDATE ${q(table)} SET ${q(c)} = ${q(c)} || ${literal(text.slice(at, at + PIECE))} WHERE "id" = ${literal(pk)};`)
      }
    }
  }
}
const partsDir = join(out, 'v2')
rmSync(partsDir, { recursive: true, force: true })
mkdirSync(partsDir, { recursive: true })
const parts: string[] = []
let current: string[] = []
let size = 0
const flush = () => {
  if (!current.length) return
  const name = join(partsDir, `${String(parts.length + 1).padStart(3, '0')}.sql`)
  writeFileSync(name, current.join('\n') + '\n')
  parts.push(name)
  current = []
  size = 0
}
for (const s of statements) {
  if (size + s.length > PART_MAX) flush()
  current.push(s)
  size += s.length
}
flush()

// ── upload.sh: the new board files and the copied images ─────────────────────────────────────────────────────────────────────────

const up = ['#!/bin/sh', '# Written by scripts/migrate-to-v2.ts build: puts the new files in R2. Read it before running it.', 'set -e']
for (const b of boardsWritten) up.push(`npx wrangler r2 object put ${sh(`${BOARDS_BUCKET}/${b.key}`)} --file ${sh(b.path)} --content-type application/octet-stream ${r2}`)
const missingImages: string[] = []
for (const c of copies) {
  if (!existsSync(c.from)) {
    missingImages.push(c.from)
    continue
  }
  up.push(`npx wrangler r2 object put ${sh(`${c.bucket}/${c.key}`)} --file ${sh(c.from)} --content-type ${sh(c.contentType)} ${r2}`)
}
writeFileSync(join(out, 'upload.sh'), up.join('\n') + '\n')

// ── The check: v2's schema, the parts, then what must hold ───────────────────────────────────────────────────────────────────────

const check = new DatabaseSync(':memory:')
check.exec('PRAGMA foreign_keys = ON')
const migrations = join(import.meta.dirname, '..', 'drizzle-v2')
for (const f of readdirSync(migrations).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
  for (const stmt of readFileSync(join(migrations, f), 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) check.exec(stmt)
}
for (const part of parts) {
  try {
    check.exec(readFileSync(part, 'utf8'))
  } catch (error) {
    fail(`${part} does not load into v2's schema: ${(error as Error).message}`)
  }
}
const count = (db: DatabaseSync, table: string) => (db.prepare(`SELECT count(*) AS n FROM ${q(table)}`).get() as { n: number }).n
const counts = ORDER.map((t) => ({ table: t, written: v2[t]?.length ?? 0, loaded: count(check, t) }))
const problems: string[] = []
for (const c of counts) if (c.written !== c.loaded) problems.push(`${c.table}: ${c.written} written, ${c.loaded} loaded`)
const fk = check.prepare('PRAGMA foreign_key_check').all()
if (fk.length) problems.push(`foreign_key_check: ${JSON.stringify(fk.slice(0, 10))}`)
// no old number id left in a link, and no old image address in any text
const TEXT_COLUMNS: [string, string][] = [
  ['projects', 'content'], ['notes', 'content'], ['articles', 'content'], ['articles', 'infobox'], ['articles', 'autolinkers'], ['messages', 'content'],
]
for (const [table, column] of TEXT_COLUMNS) {
  const n = (check.prepare(`SELECT count(*) AS n FROM ${q(table)} WHERE ${q(column)} LIKE ?`).get(`%${imagesUrl}/%`) as { n: number }).n
  if (n) problems.push(`${table}.${column}: ${n} rows still have an old image address`)
}
const unchangedLinks = rw.issues.filter((i) => /^link to|^panel /.test(i.what)).length

// ── The report ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const oldCounts = Object.fromEntries(['user', 'account', 'session', 'verification', 'passkey', 'auth_event', ...ID_TABLES].map((t) => [t, rowsOf(t).length]))
const NEW_NAME: Record<string, string> = { images: 'file', object_rights: 'object_right' }
const lines = [
  `# Database v2: build report`,
  '',
  `Built ${new Date().toISOString()} in ${((Date.now() - started) / 1000).toFixed(1)} s from \`${oldSql}\` (sha256 ${createHash('sha256').update(readFileSync(oldSql)).digest('hex').slice(0, 16)}…).`,
  `Site ${site}, images from ${imagesUrl}/${imagesFolder}, files at ${filesUrl}. R2 commands: ${local ? 'local' : 'remote'}.`,
  '',
  problems.length ? `## ✗ ${problems.length} problems: do not use this build\n\n${problems.map((p) => `- ${p}`).join('\n')}` : '## ✓ Checks passed (counts loaded, foreign keys, no old image address left)',
  '',
  '## Rows',
  '',
  '| Table (old → v2) | Old | v2 |',
  '|---|---:|---:|',
  ...Object.entries(oldCounts).map(([t, n]) => `| ${t}${NEW_NAME[t] ? ` → ${NEW_NAME[t]}` : ''} | ${n} | ${v2[NEW_NAME[t] ?? t]?.length ?? 0} |`),
  `| legacy_id | — | ${legacy.length} |`,
  '',
  `## Files`,
  '',
  `- Board files rewritten (version 3): ${boardsWritten.length} of ${oldRows.maps.filter((m) => m.file_key).length}`,
  `- Images to copy: ${copies.length - missingImages.length} of ${copies.length}`,
  ...boardIssues.map((i) => `- ${i}`),
  ...missingImages.map((m) => `- not downloaded: ${m}`),
  '',
  `## What was not understood or pointed at nothing (${rw.issues.length}; ${unchangedLinks} links or panes kept as they were)`,
  '',
  ...(rw.issues.length ? rw.issues.map((i) => `- ${i.where}: ${i.what}`) : ['None.']),
  '',
  `## Next`,
  '',
  `SQL in ${parts.length} parts (${partsDir}), in order; then \`sh ${join(out, 'upload.sh')}\` (${up.length - 3} files).`,
  '',
]
writeFileSync(join(out, 'report.md'), lines.join('\n'))
console.log(lines.slice(0, 7).join('\n'))
console.log(`Report: ${join(out, 'report.md')}`)
if (problems.length) process.exit(1)
