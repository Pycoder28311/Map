// A rehearsal of the move to database v2 (docs/plans/48 §3) on made-up data: today's schema (drizzle/0000–0020) with one row of every
// kind and the files in R2 they point at, exported like `wrangler d1 export`, then scripts/migrate-to-v2.ts build, then the result read
// back: every reference, link, image and board file points at the new ids, and nothing points at nothing.
import { decodeBoard, encodeBoard } from '@map/shared/board/boardCodec'
import { POINT_DEFAULT } from '@map/shared/board/pointLabels'
import { DEFAULT_STYLE } from '@map/shared/board/style'
import type { Board, BoardObject } from '@map/shared/board/types'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const API = join(import.meta.dirname, '..', '..')
const SITE = 'https://map.example.com'
const IMAGES = 'https://images.example.com'
const IMG_KEY = 'map/img/0f8fad5b-d9cb-469f-a165-70867728950e.jpg'
const GONE_IMG = `${IMAGES}/map/img/11111111-1111-4111-8111-111111111111.png`
const T = 1_760_000_000 // a date, in the old whole seconds

type Row = Record<string, string | number | null>

/** Today's database: migrations 0000–0020, then made-up rows */
function oldDatabase() {
  const db = new DatabaseSync(':memory:')
  const dir = join(API, 'drizzle')
  for (const f of readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()) {
    for (const stmt of readFileSync(join(dir, f), 'utf8').split('--> statement-breakpoint')) if (stmt.trim()) db.exec(stmt)
  }
  const insert = (table: string, row: Row) => {
    const cols = Object.keys(row)
    db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c]!))
  }
  for (const id of ['u1', 'u2']) {
    insert('user', { id, name: id, email: `${id}@example.com`, email_verified: 1, created_at: T * 1000, updated_at: T * 1000 })
  }
  insert('session', { id: 's1', expires_at: (T + 9999) * 1000, token: 'tok', created_at: T * 1000, updated_at: T * 1000, user_id: 'u1' })
  insert('account', { id: 'a1', account_id: 'u1', provider_id: 'credential', user_id: 'u1', password: 'hash', created_at: T * 1000, updated_at: T * 1000 })
  const obj = { user_id: 'u1', created_at: T, updated_at: T + 1 }
  insert('projects', { id: 3, ...obj, title: 'Greece', content: '<p>p</p>', pinned: 1, position: 'a1', visibility: 'public', version: 2 })
  insert('folders', { id: 4, ...obj, title: 'Top', object_type: 'project', object_id: 3 })
  insert('folders', { id: 5, ...obj, title: 'Inside', object_type: 'folder', object_id: 4 })
  insert('images', { id: 1, user_id: 'u1', key: IMG_KEY, content_type: 'image/jpeg', size: 4, created_at: T })
  const longText = `<p>${'λ'.repeat(30_000)}</p><p>${'x'.repeat(30_000)}</p>`
  insert('articles', {
    id: 6,
    ...obj,
    title: 'Athens',
    object_type: 'folder',
    object_id: 5,
    content:
      `<p><a href="#mapl:k=object&amp;ty=project&amp;id=3" target="_blank" rel="noopener noreferrer nofollow">g</a> ` +
      `<a href="#mapl:k=msg&amp;id=8" target="_blank" rel="noopener noreferrer nofollow">m</a> ` +
      `<img src="${IMAGES}/${IMG_KEY}" alt=""><img src="${GONE_IMG}" alt=""></p>` +
      longText,
    infobox: JSON.stringify({ image: `${IMAGES}/${IMG_KEY}`, name: 'Athens', rows: [] }),
    autolinkers: JSON.stringify([{ id: 'r1', phrases: ['Greece'], link: '#mapl:k=object&ty=project&id=3', by: 'u1' }]),
  })
  insert('maps', { id: 7, ...obj, title: 'World', file_key: 'boards/old-7.bin', file_version: 3, file_size: 10, saved_at: T + 5, visibility: 'public' })
  insert('maps', { id: 9, ...obj, title: 'World, branch', branch_of: 7, forked_from: 7, forked_version: 3 })
  db.exec('UPDATE maps SET branch_of = 7 WHERE id = 7')
  insert('notes', { id: 10, ...obj, title: 'On the map', object_type: 'project', object_id: 3, attached_type: 'map', attached_id: 7, attached_node: 1 })
  insert('notes', { id: 11, ...obj, title: 'On a map that is gone', attached_type: 'map', attached_id: 99 })
  insert('notes', { id: 12, ...obj, title: 'On the article', attached_type: 'article', attached_id: 6 })
  insert('layouts', { id: 2, ...obj, template: '2-cols', panel_a: 'note:10', panel_b: 'dashboard' })
  insert('object_rights', { id: 1, object_type: 'articles', object_id: 6, user_id: 'u2', role: 'editor', granted_by: 'u1', created_at: T })
  insert('follows', { id: 1, follower_id: 'u2', followee_id: 'u1', created_at: T })
  insert('invitations', { id: 1, type: 'collaboration', sender_id: 'u1', recipient_id: 'u2', object_type: 'maps', object_id: 7, payload: '{"role":"reader"}', created_at: T })
  insert('messages', { id: 8, article_id: 6, user_id: 'u2', title: 'Fix', content: '<p>x</p>', created_at: T, updated_at: T })
  insert('message_replies', { id: 1, message_id: 8, user_id: 'u1', content: 'done', created_at: T, updated_at: T })
  insert('comments', { id: 1, article_id: 6, user_id: 'u2', content: 'top', reply_count: 1, created_at: T, updated_at: T })
  insert('comments', { id: 2, article_id: 6, user_id: 'u1', parent_id: 1, depth: 2, content: 'reply', created_at: T, updated_at: T })
  return db
}

/** Like `wrangler d1 export`: the schema, then an INSERT per row */
function exportSql(db: DatabaseSync) {
  const lines = ['PRAGMA defer_foreign_keys=TRUE;']
  const tables = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string; sql: string }[]
  for (const t of tables) {
    lines.push(`${t.sql};`)
    for (const row of db.prepare(`SELECT * FROM "${t.name}"`).all() as Row[]) {
      const values = Object.values(row).map((v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`))
      lines.push(`INSERT INTO "${t.name}" (${Object.keys(row).map((c) => `"${c}"`).join(',')}) VALUES(${values.join(',')});`)
    }
  }
  for (const o of db.prepare(`SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND sql IS NOT NULL`).all() as { sql: string }[]) lines.push(`${o.sql};`)
  return lines.join('\n')
}

const line = { layer: 1, name: 'Road', kind: 'line', style: DEFAULT_STYLE, points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }
const oldBoard: Board = {
  nextId: 3,
  background: `${IMAGES}/${IMG_KEY}`,
  objects: [
    { ...line, id: 1, links: [{ to: 'board', id: 2 }, { to: 'sidebar', id: 'note:10' }], ref: { type: 'articles', id: '6' } } as BoardObject,
    {
      layer: 1,
      name: 'Pin',
      id: 2,
      kind: 'point',
      anchor: { x: 1, y: 1 },
      ...POINT_DEFAULT,
      links: [],
      infobox: { image: `${IMAGES}/${IMG_KEY}`, banner: null, name: 'Pin', rows: [] },
    } as BoardObject,
  ],
}

let out: string
let v2: DatabaseSync
let report: string
const one = <T = Row>(sql: string, ...params: string[]) => v2.prepare(sql).get(...params) as T
const legacy = (table: string, old: number) => one<{ new_id: string }>('SELECT new_id FROM legacy_id WHERE "table" = ? AND old_id = ?', table, String(old)).new_id

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'map-v2-'))
  writeFileSync(join(out, 'old.sql'), exportSql(oldDatabase()))
  const put = (path: string, bytes: Uint8Array) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
  }
  put(join(out, 'old-files', 'map-boards', 'boards/old-7.bin'), brotliCompressSync(encodeBoard(oldBoard, 2)))
  put(join(out, 'old-files', 'growme-images', IMG_KEY), Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))
  const run = (...args: string[]) =>
    execFileSync(join(API, '..', '..', 'node_modules', '.bin', 'tsx'), [join(API, 'scripts', 'migrate-to-v2.ts'), ...args, '--out', out, '--local'], { cwd: API, encoding: 'utf8' })
  run('plan')
  run('build', '--site', SITE, '--images-url', IMAGES, '--images-folder', 'map')
  report = readFileSync(join(out, 'report.md'), 'utf8')
  // the parts, loaded the way D1 will: v2's schema first, then each part in order
  v2 = new DatabaseSync(':memory:')
  v2.exec('PRAGMA foreign_keys = ON')
  for (const stmt of readFileSync(join(API, 'drizzle-v2', '0000_baseline.sql'), 'utf8').split('--> statement-breakpoint')) v2.exec(stmt)
  for (const part of readdirSync(join(out, 'v2')).sort()) v2.exec(readFileSync(join(out, 'v2', part), 'utf8'))
}, 60_000)
afterAll(() => (process.env.KEEP_REHEARSAL ? console.log(out) : rmSync(out, { recursive: true, force: true })))

describe('rehearsal: today’s database → v2', () => {
  it('passes its own checks, and reports what pointed at nothing', () => {
    expect(report).toContain('✓ Checks passed')
    expect(report).toContain('notes 11 attached: maps 99 does not exist')
    expect(report).toContain(`image ${GONE_IMG}: no such file, dropped`)
    expect(v2.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('download.sh and upload.sh copy exactly the files, with local commands for a rehearsal', () => {
    const download = readFileSync(join(out, 'download.sh'), 'utf8')
    expect(download).toContain("npx wrangler r2 object get 'map-boards/boards/old-7.bin'")
    expect(download).toContain(`'growme-images/${IMG_KEY}'`)
    expect(download).not.toContain('--remote')
    const upload = readFileSync(join(out, 'upload.sh'), 'utf8').split('\n').filter((l) => l.startsWith('npx'))
    expect(upload).toHaveLength(2)
    expect(upload.join('\n')).toMatch(/'map-files\/[0-9a-f-]{36}\.jpg'.*--content-type 'image\/jpeg' --local/)
  })

  it('accounts and sessions are copied as they are', () => {
    expect(one('SELECT count(*) AS n FROM user')).toEqual({ n: 2 })
    expect(one('SELECT token, user_id FROM session')).toEqual({ token: 'tok', user_id: 'u1' })
    expect(one('SELECT password FROM account')).toEqual({ password: 'hash' })
  })

  it('every row has a UUID, its old id kept in legacy_id with its owner', () => {
    const project = one<Row>('SELECT * FROM projects')
    expect(project.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(legacy('projects', 3)).toBe(project.id)
    expect(one('SELECT user_id FROM legacy_id WHERE "table" = \'projects\'')).toEqual({ user_id: 'u1' })
    // the same columns and values; dates in milliseconds
    expect(project).toMatchObject({ title: 'Greece', content: '<p>p</p>', pinned: 1, position: 'a1', visibility: 'public', version: 2, created_at: T * 1000, updated_at: (T + 1) * 1000 })
  })

  it('parents become project_id / folder_id', () => {
    expect(one('SELECT project_id, folder_id FROM folders WHERE title = ?', 'Top')).toEqual({ project_id: legacy('projects', 3), folder_id: null })
    expect(one('SELECT project_id, folder_id FROM folders WHERE title = ?', 'Inside')).toEqual({ project_id: null, folder_id: legacy('folders', 4) })
    expect(one('SELECT folder_id FROM articles')).toEqual({ folder_id: legacy('folders', 5) })
  })

  it("attachments become foreign keys; one to a map that is gone is cleared", () => {
    expect(one('SELECT attached_map_id, attached_article_id, attached_node FROM notes WHERE title = ?', 'On the map')).toEqual({ attached_map_id: legacy('maps', 7), attached_article_id: null, attached_node: 1 })
    expect(one('SELECT attached_map_id, attached_node FROM notes WHERE title = ?', 'On a map that is gone')).toEqual({ attached_map_id: null, attached_node: null })
    expect(one('SELECT attached_article_id FROM notes WHERE title = ?', 'On the article')).toEqual({ attached_article_id: legacy('articles', 6) })
  })

  it('article text, Info box and autolinkers: new ids and file addresses, the long text whole', () => {
    const a = one<{ content: string; infobox: string; autolinkers: string }>('SELECT content, infobox, autolinkers FROM articles')
    expect(a.content).toContain(`#mapl:k=object&amp;ty=project&amp;id=${legacy('projects', 3)}`)
    expect(a.content).toContain(`#mapl:k=msg&amp;id=${legacy('messages', 8)}`)
    const file = one<{ id: string }>('SELECT id FROM file')
    expect(a.content).toContain(`<img src="${SITE}/api/files/${file.id}.jpg"`)
    expect(a.content).not.toContain(IMAGES)
    expect(a.content).toContain('λ'.repeat(30_000))
    expect(JSON.parse(a.infobox).image).toBe(`${SITE}/api/files/${file.id}.jpg`)
    expect(JSON.parse(a.autolinkers)[0].link).toBe(`#mapl:k=object&ty=project&id=${legacy('projects', 3)}`)
  })

  it('maps: branches, the board file as version 3 under a new key', () => {
    const world = one<Row>('SELECT * FROM maps WHERE title = ?', 'World')
    const branch = one<Row>('SELECT * FROM maps WHERE title = ?', 'World, branch')
    expect(world.branch_of).toBe(world.id)
    expect(branch).toMatchObject({ branch_of: world.id, forked_from: world.id, forked_version: 3, file_key: null, file_version: 0 })
    expect(world).toMatchObject({ file_version: 3, saved_at: (T + 5) * 1000 })
    expect(world.file_key).toMatch(/^boards\/[0-9a-f-]{36}\.bin$/)
    const bytes = brotliDecompressSync(readFileSync(join(out, 'new-files', 'map-boards', String(world.file_key))))
    expect(world.file_size).toBe(readFileSync(join(out, 'new-files', 'map-boards', String(world.file_key))).length)
    expect(bytes[0]).toBe(3)
    const board = decodeBoard(new Uint8Array(bytes))
    const [road, pin] = board.objects as (BoardObject & { infobox?: { image: string } })[]
    expect(road!.ref).toEqual({ type: 'articles', id: legacy('articles', 6) })
    expect(road!.links).toEqual([{ to: 'board', id: 2 }, { to: 'sidebar', id: `note:${legacy('notes', 10)}` }])
    const file = one<{ id: string }>('SELECT id FROM file')
    expect(pin!.infobox!.image).toBe(`${SITE}/api/files/${file.id}.jpg`)
    expect(board.background).toBe(`${SITE}/api/files/${file.id}.jpg`)
    expect(board.nextId).toBe(3)
  })

  it('layouts, rights, invitations, follows, messages, replies and comments', () => {
    expect(one('SELECT panel_a, panel_b FROM layouts')).toEqual({ panel_a: `note:${legacy('notes', 10)}`, panel_b: 'dashboard' })
    expect(one('SELECT resource, row_id, user_id, role FROM object_right')).toEqual({ resource: 'articles', row_id: legacy('articles', 6), user_id: 'u2', role: 'editor' })
    expect(one('SELECT object_type, object_id, status FROM invitations')).toEqual({ object_type: 'maps', object_id: legacy('maps', 7), status: 'pending' })
    expect(one('SELECT follower_id, followee_id FROM follows')).toEqual({ follower_id: 'u2', followee_id: 'u1' })
    expect(one('SELECT article_id FROM messages')).toEqual({ article_id: legacy('articles', 6) })
    expect(one('SELECT message_id FROM message_replies')).toEqual({ message_id: legacy('messages', 8) })
    expect(one('SELECT parent_id, depth FROM comments WHERE content = ?', 'reply')).toEqual({ parent_id: legacy('comments', 1), depth: 2 })
    expect(existsSync(join(out, 'v2', '001.sql'))).toBe(true)
  })
})
