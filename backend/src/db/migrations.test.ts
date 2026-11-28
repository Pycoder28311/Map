// The migrations as D1 runs them, on an in-memory SQLite: here, 0008 (integer positions → fractional-indexing keys) on rows
// written with the schema before it
import { integerKey } from '@map/shared'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'

// Tests run from backend/
const folder = 'drizzle/'
const files = readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()
const run = (db: DatabaseSync, file: string) => {
  for (const statement of readFileSync(folder + file, 'utf8').split('--> statement-breakpoint')) db.exec(statement)
}

// The shared tables as they were up to 0015 (0016 drops object_cards)
const TABLES = ['projects', 'notes', 'folders', 'articles', 'object_cards']

describe('0008: positions become keys', () => {
  const db = new DatabaseSync(':memory:')
  const before = files.filter((f) => f < '0008')
  for (const file of before) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  for (const user of ['u1', 'u2']) db.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(user, user, `${user}@x.test`, now, now)
  // 6000 rows per table (keys up to the three-digit ones: c000…): two users, some pinned, every old position 0
  db.exec('BEGIN')
  for (const table of TABLES) {
    const insert = db.prepare(`INSERT INTO ${table} (user_id, title, created_at, updated_at, pinned, position) VALUES (?, ?, ?, ?, ?, 0)`)
    for (let i = 0; i < 6000; i++) insert.run(i % 3 === 0 ? 'u2' : 'u1', `t${i}`, now, now, i % 7 === 0 ? 1 : 0)
  }
  db.exec('COMMIT')
  const order = (table: string, user: string) =>
    (db.prepare(`SELECT id FROM ${table} WHERE user_id = ? AND archived = 0 ORDER BY pinned DESC, position, id`).all(user) as { id: number }[]).map((r) => r.id)
  const old = Object.fromEntries(TABLES.map((t) => [t, [order(t, 'u1'), order(t, 'u2')]]))
  run(db, files.find((f) => f.startsWith('0008'))!)

  it('gives each user\'s rows the keys a0, a1, … in the order they had', () => {
    for (const table of TABLES) {
      for (const [i, user] of ['u1', 'u2'].entries()) {
        const rows = db.prepare(`SELECT id, position FROM ${table} WHERE user_id = ? ORDER BY pinned DESC, position, id`).all(user) as { id: number; position: string }[]
        expect(rows.map((r) => r.id)).toEqual(old[table][i])
        expect(rows.map((r) => r.position)).toEqual(rows.map((_, n) => integerKey(n)))
      }
    }
  })

  it('makes position a text column with the list index back, and reads a group\'s last key through it', () => {
    for (const table of TABLES) {
      const column = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string }[]).find((c) => c.name === 'position')
      expect(column?.type.toLowerCase()).toBe('text')
      const linked = table !== 'projects'
      const plan = db
        .prepare(
          `EXPLAIN QUERY PLAN SELECT position FROM ${table} WHERE user_id = ? AND archived = 0 ${linked ? 'AND object_type IS NULL AND object_id IS NULL' : ''} AND pinned = 0 ORDER BY position DESC, id DESC LIMIT 1`,
        )
        .all('u1') as { detail: string }[]
      const text = plan.map((p) => p.detail).join(' | ')
      expect(text).toContain(`${table}_list_idx`)
      expect(text).not.toContain('TEMP B-TREE')
    }
  })
})

describe('0011 + 0012: sharing and messages', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f < '0011')) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  const addUser = (id: string) => db.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, id, `${id}@x.test`, now, now)
  addUser('owner')
  addUser('other')
  // A row of each table written before the migrations
  for (const table of TABLES) db.prepare(`INSERT INTO ${table} (user_id, title, created_at, updated_at) VALUES ('owner', 'old', ?, ?)`).run(now, now)
  for (const file of files.filter((f) => f >= '0011' && f < '0016')) run(db, file)
  const NAMES: Record<string, string> = { projects: 'projects', notes: 'notes', folders: 'folders', articles: 'articles', object_cards: 'objectCards' }

  it('only adds columns: the old rows keep their data and get private, version 0', () => {
    for (const table of TABLES) {
      expect(db.prepare(`SELECT title, visibility, version, edited_by FROM ${table}`).all()[0]).toEqual({ title: 'old', visibility: 'private', version: 0, edited_by: null })
    }
  })

  it('deleting a row deletes its rights (each table its own type), and nothing else', () => {
    const give = (type: string, id: number) =>
      db.prepare("INSERT INTO object_rights (object_type, object_id, user_id, role, created_at) VALUES (?, ?, 'other', 'reader', ?)").run(type, id, now)
    for (const table of TABLES) give(NAMES[table], 1)
    db.prepare('DELETE FROM notes WHERE id = 1').run()
    const left = (db.prepare('SELECT object_type FROM object_rights ORDER BY object_type').all() as { object_type: string }[]).map((r) => r.object_type)
    expect(left).toEqual(['articles', 'folders', 'objectCards', 'projects'])
  })

  it('an account deleted with its rows takes their rights with it (the cascade runs the triggers)', () => {
    db.prepare("DELETE FROM user WHERE id = 'owner'").run()
    expect(db.prepare('SELECT count(*) AS n FROM object_rights').all()[0]).toEqual({ n: 0 })
  })

  it('refuses an unknown table or role, and a person twice on one row', () => {
    addUser('owner')
    db.prepare("INSERT INTO notes (user_id, title, created_at, updated_at) VALUES ('owner', 'n', ?, ?)").run(now, now)
    const insert = db.prepare('INSERT INTO object_rights (object_type, object_id, user_id, role, created_at) VALUES (?, 2, ?, ?, ?)')
    expect(() => insert.run('layouts', 'other', 'reader', now)).toThrow()
    expect(() => insert.run('notes', 'other', 'admin', now)).toThrow()
    insert.run('notes', 'other', 'reader', now)
    expect(() => insert.run('notes', 'other', 'editor', now)).toThrow()
  })

  it('messages: go with their article; a deleted author becomes null; never empty', () => {
    db.prepare("INSERT INTO articles (user_id, title, created_at, updated_at) VALUES ('owner', 'a', ?, ?)").run(now, now)
    const article = (db.prepare('SELECT max(id) AS id FROM articles').all()[0] as { id: number }).id
    const add = db.prepare('INSERT INTO messages (article_id, user_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    expect(() => add.run(article, 'other', '', '', now, now)).toThrow()
    add.run(article, 'other', 't', '', now, now)
    db.prepare("DELETE FROM user WHERE id = 'other'").run()
    expect(db.prepare('SELECT user_id FROM messages').all()[0]).toEqual({ user_id: null })
    db.prepare('DELETE FROM articles WHERE id = ?').run(article)
    expect(db.prepare('SELECT count(*) AS n FROM messages').all()[0]).toEqual({ n: 0 })
  })
})

describe('0013: articles get autolinkers', () => {
  it('only adds the column: an old article keeps its data and starts with none', () => {
    const db = new DatabaseSync(':memory:')
    for (const file of files.filter((f) => f < '0013')) run(db, file)
    const now = Math.floor(Date.now() / 1000)
    db.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u', 'u', 'u@x.test', 1, ?, ?)").run(now, now)
    db.prepare("INSERT INTO articles (user_id, title, content, created_at, updated_at) VALUES ('u', 'old', '<p>x</p>', ?, ?)").run(now, now)
    run(db, files.find((f) => f.startsWith('0013'))!)
    expect(db.prepare('SELECT title, content, autolinkers FROM articles').all()[0]).toEqual({ title: 'old', content: '<p>x</p>', autolinkers: '[]' })
  })
})

describe('0014: message replies and comments', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f <= '0014z')) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  for (const id of ['owner', 'other']) db.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, id, `${id}@x.test`, now, now)
  db.prepare("INSERT INTO articles (user_id, title, created_at, updated_at) VALUES ('owner', 'a', ?, ?)").run(now, now)
  const lastId = (table: string) => (db.prepare(`SELECT max(id) AS id FROM ${table}`).all()[0] as { id: number }).id
  const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).all()[0] as { n: number }).n
  const addComment = db.prepare('INSERT INTO comments (article_id, user_id, parent_id, depth, content, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)')

  it('a message takes its replies with it; a deleted author becomes null; never empty', () => {
    db.prepare("INSERT INTO messages (article_id, user_id, title, content, created_at, updated_at) VALUES (1, 'owner', 't', '', ?, ?)").run(now, now)
    const message = lastId('messages')
    const add = db.prepare('INSERT INTO message_replies (message_id, user_id, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    expect(() => add.run(message, 'other', '  ', now, now)).toThrow()
    add.run(message, 'other', 'yes', now, now)
    add.run(message, 'owner', 'no', now, now)
    db.prepare("DELETE FROM user WHERE id = 'other'").run()
    expect(db.prepare('SELECT user_id FROM message_replies ORDER BY id').all()).toEqual([{ user_id: null }, { user_id: 'owner' }])
    db.prepare('DELETE FROM messages WHERE id = ?').run(message)
    expect(count('message_replies')).toBe(0)
  })

  it('comments: a deleted comment takes every level under it; levels 1 to 5 only; never empty', () => {
    addComment.run('owner', null, 1, 'top', now, now)
    let parent = lastId('comments')
    const top = parent
    for (const depth of [2, 3, 4, 5]) {
      addComment.run('owner', parent, depth, `level ${depth}`, now, now)
      parent = lastId('comments')
    }
    expect(() => addComment.run('owner', parent, 6, 'too deep', now, now)).toThrow()
    expect(() => addComment.run('owner', null, 1, ' ', now, now)).toThrow()
    addComment.run('owner', null, 1, 'another', now, now)
    db.prepare('DELETE FROM comments WHERE id = ?').run(top)
    expect(db.prepare('SELECT content FROM comments').all()).toEqual([{ content: 'another' }])
  })

  it('an article takes its comments with it; reads them through its index', () => {
    const plan = (db.prepare('EXPLAIN QUERY PLAN SELECT id FROM comments WHERE article_id = 1 AND parent_id IS NULL ORDER BY id DESC LIMIT 21').all() as { detail: string }[])
      .map((p) => p.detail)
      .join(' | ')
    expect(plan).toContain('comments_article_idx')
    expect(plan).not.toContain('TEMP B-TREE')
    db.prepare('DELETE FROM articles WHERE id = 1').run()
    expect(count('comments')).toBe(0)
  })
})

describe('0015: maps, and notes attached to one thing', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f < '0015')) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  db.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u', 'u', 'u@x.test', 1, ?, ?)").run(now, now)
  db.prepare("INSERT INTO notes (user_id, title, created_at, updated_at) VALUES ('u', 'old', ?, ?)").run(now, now)
  const before = db.prepare('SELECT id, title FROM notes').all()
  run(db, files.find((f) => f.startsWith('0015'))!)

  it('only adds the columns to notes: an old note keeps its id and data, attached to nothing', () => {
    expect(db.prepare('SELECT id, title FROM notes').all()).toEqual(before)
    expect(db.prepare('SELECT attached_type, attached_id, attached_node FROM notes').all()[0]).toEqual({ attached_type: null, attached_id: null, attached_node: null })
  })

  it('a map\'s notes are read through the index of attached notes only', () => {
    const plan = (db.prepare("EXPLAIN QUERY PLAN SELECT id FROM notes WHERE user_id = 'u' AND attached_type = 'map' AND attached_id = 1 AND attached_node IS NULL").all() as { detail: string }[])
      .map((p) => p.detail)
      .join(' | ')
    expect(plan).toContain('notes_attached_idx')
  })

  it('makes the maps table: a new map has no file yet (version 0)', () => {
    db.prepare("INSERT INTO maps (user_id, title, created_at, updated_at) VALUES ('u', 'M', ?, ?)").run(now, now)
    expect(db.prepare('SELECT title, branch_of, file_key, file_version, archived, position FROM maps').all()[0]).toEqual({ title: 'M', branch_of: 0, file_key: null, file_version: 0, archived: 0, position: 'a0' })
  })
})

describe('0016: object cards are gone', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f < '0016')) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  db.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('owner', 'o', 'o@x.test', 1, ?, ?)").run(now, now)
  db.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('other', 'x', 'x@x.test', 1, ?, ?)").run(now, now)
  for (const table of ['notes', 'object_cards']) db.prepare(`INSERT INTO ${table} (user_id, title, created_at, updated_at) VALUES ('owner', 'old', ?, ?)`).run(now, now)
  const give = db.prepare("INSERT INTO object_rights (object_type, object_id, user_id, role, created_at) VALUES (?, 1, 'other', 'reader', ?)")
  give.run('notes', now)
  give.run('objectCards', now)
  run(db, files.find((f) => f.startsWith('0016'))!)

  it('drops the table and the rights given on its rows, and keeps the others', () => {
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'object_cards'").all()).toEqual([])
    expect(db.prepare('SELECT object_type FROM object_rights').all()).toEqual([{ object_type: 'notes' }])
  })

  it('no longer takes a right on an object card, and still cleans up after the other tables', () => {
    expect(() => give.run('objectCards', now)).toThrow()
    db.prepare('DELETE FROM notes WHERE id = 1').run()
    expect(db.prepare('SELECT count(*) AS n FROM object_rights').all()[0]).toEqual({ n: 0 })
  })
})

describe('0017 + 0018: follows, invitations, shared maps', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f < '0017')) run(db, file)
  const now = Math.floor(Date.now() / 1000)
  const addUser = (id: string) => db.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, id, `${id}@x.test`, now, now)
  for (const id of ['owner', 'other', 'third']) addUser(id)
  for (const table of ['projects', 'notes', 'folders', 'articles', 'maps']) db.prepare(`INSERT INTO ${table} (user_id, title, created_at, updated_at) VALUES ('owner', 'old', ?, ?)`).run(now, now)
  // Rights given before, with ids that must survive the rebuild
  db.prepare("INSERT INTO object_rights (id, object_type, object_id, user_id, role, created_at) VALUES (7, 'notes', 1, 'other', 'reader', ?)").run(now)
  db.prepare("INSERT INTO object_rights (id, object_type, object_id, user_id, role, created_at) VALUES (9, 'articles', 1, 'other', 'editor', ?)").run(now)
  for (const file of files.filter((f) => f >= '0017')) run(db, file)
  const count = (table: string, where = '1') => (db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).all()[0] as { n: number }).n
  const invite = db.prepare("INSERT INTO invitations (type, sender_id, recipient_id, object_type, object_id, payload, status, created_at) VALUES ('collaboration', ?, ?, ?, ?, '{\"role\":\"reader\"}', ?, ?)")

  it('keeps every right and its id; an old map becomes private, version 0', () => {
    expect(db.prepare('SELECT id, object_type, role FROM object_rights ORDER BY id').all()).toEqual([
      { id: 7, object_type: 'notes', role: 'reader' },
      { id: 9, object_type: 'articles', role: 'editor' },
    ])
    expect(db.prepare('SELECT title, visibility, version, edited_by FROM maps').all()[0]).toEqual({ title: 'old', visibility: 'private', version: 0, edited_by: null })
  })

  it('takes a right on a map, and every table still cleans up its rights', () => {
    db.prepare("INSERT INTO object_rights (object_type, object_id, user_id, role, created_at) VALUES ('maps', 1, 'other', 'reader', ?)").run(now)
    db.prepare('DELETE FROM maps WHERE id = 1').run()
    db.prepare('DELETE FROM notes WHERE id = 1').run()
    expect(db.prepare('SELECT object_type FROM object_rights').all()).toEqual([{ object_type: 'articles' }])
  })

  it('follows: once per pair, never oneself', () => {
    const follow = db.prepare('INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)')
    follow.run('owner', 'other', now)
    expect(() => follow.run('owner', 'other', now)).toThrow()
    expect(() => follow.run('owner', 'owner', now)).toThrow()
    follow.run('other', 'owner', now)
    expect(count('follows')).toBe(2)
  })

  it('invitations: one pending per item and person, a new one after an answer; no notes, no unknown kind, never oneself', () => {
    invite.run('owner', 'other', 'articles', 1, 'pending', now)
    expect(() => invite.run('owner', 'other', 'articles', 1, 'pending', now)).toThrow()
    db.prepare("UPDATE invitations SET status = 'declined'").run()
    invite.run('owner', 'other', 'articles', 1, 'pending', now)
    expect(() => invite.run('owner', 'other', 'notes', 1, 'pending', now)).toThrow()
    expect(() => invite.run('owner', 'owner', 'articles', 1, 'pending', now)).toThrow()
    expect(() => invite.run('owner', 'other', 'articles', 1, 'maybe', now)).toThrow()
    expect(() => db.prepare("INSERT INTO invitations (type, sender_id, recipient_id, created_at) VALUES ('party', 'owner', 'other', ?)").run(now)).toThrow()
    expect(count('invitations')).toBe(2)
  })

  it('the inbox is read through its index', () => {
    const plan = (db.prepare("EXPLAIN QUERY PLAN SELECT id FROM invitations WHERE recipient_id = 'other' AND status = 'pending' ORDER BY id DESC LIMIT 21").all() as { detail: string }[])
      .map((p) => p.detail)
      .join(' | ')
    expect(plan).toContain('invitations_recipient_idx')
    expect(plan).not.toContain('TEMP B-TREE')
  })

  it('an item takes its invitations with it; an account takes its follows and invitations', () => {
    db.prepare("INSERT INTO folders (user_id, title, created_at, updated_at) VALUES ('owner', 'f', ?, ?)").run(now, now)
    const folder = (db.prepare('SELECT max(id) AS id FROM folders').all()[0] as { id: number }).id
    invite.run('owner', 'third', 'folders', folder, 'pending', now)
    db.prepare('DELETE FROM folders WHERE id = ?').run(folder)
    expect(count('invitations', "object_type = 'folders'")).toBe(0)
    db.prepare('DELETE FROM articles WHERE id = 1').run()
    expect(count('invitations')).toBe(0)
    invite.run('owner', 'other', 'projects', 1, 'pending', now)
    db.prepare("DELETE FROM user WHERE id = 'other'").run()
    expect(count('invitations')).toBe(0)
    expect(count('follows')).toBe(0)
  })
})

describe('0019: Explore indexes', () => {
  it('only adds indexes; the public list of each table reads through its own, with no sort', () => {
    const db = new DatabaseSync(':memory:')
    for (const file of files.filter((f) => f < '0019')) run(db, file)
    const before = (db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").all()[0] as { n: number }).n
    run(db, files.find((f) => f.startsWith('0019'))!)
    expect((db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").all()[0] as { n: number }).n).toBe(before)
    for (const table of ['articles', 'maps', 'projects', 'folders']) {
      const plan = (db.prepare(`EXPLAIN QUERY PLAN SELECT id FROM ${table} WHERE visibility = 'public' AND archived = 0 ORDER BY created_at DESC, id DESC LIMIT 25`).all() as { detail: string }[])
        .map((p) => p.detail)
        .join(' | ')
      expect(plan).toContain(`${table}_explore_idx`)
      expect(plan).not.toContain('TEMP B-TREE')
    }
  })
})

describe('0020: likes and my comments', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON') // as D1
  for (const file of files.filter((f) => f < '0020')) run(db, file)
  const tablesBefore = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name)
  run(db, files.find((f) => f.startsWith('0020'))!)
  const now = Math.floor(Date.now() / 1000)
  for (const id of ['owner', 'fan']) db.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)').run(id, id, `${id}@x.test`, now, now)
  for (const table of ['articles', 'maps', 'projects', 'folders']) db.prepare(`INSERT INTO ${table} (user_id, title, created_at, updated_at) VALUES ('owner', 't', ?, ?)`).run(now, now)
  const like = db.prepare('INSERT INTO likes (user_id, object_type, object_id, created_at) VALUES (?, ?, ?, ?)')
  const count = (where = '1') => (db.prepare(`SELECT count(*) AS n FROM likes WHERE ${where}`).all()[0] as { n: number }).n
  const plan = (query: string) => (db.prepare(`EXPLAIN QUERY PLAN ${query}`).all() as { detail: string }[]).map((p) => p.detail).join(' | ')

  it('only adds the likes table (and indexes)', () => {
    const after = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name)
    expect(after.filter((t) => !tablesBefore.includes(t))).toEqual(['likes'])
  })

  it('a like once per person and object; only the likable tables', () => {
    like.run('fan', 'articles', 1, now)
    expect(() => like.run('fan', 'articles', 1, now)).toThrow()
    expect(() => like.run('fan', 'notes', 1, now)).toThrow()
    like.run('owner', 'articles', 1, now)
    expect(count()).toBe(2)
  })

  it('reads my likes, an object\'s count and my comments through their indexes, with no sort', () => {
    const mine = plan("SELECT id FROM likes WHERE user_id = 'fan' AND id < 100 ORDER BY id DESC LIMIT 4")
    expect(mine).toContain('likes_user_idx')
    expect(mine).not.toContain('TEMP B-TREE')
    expect(plan("SELECT count(*) FROM likes WHERE object_type = 'maps' AND object_id = 1")).toContain('likes_object_idx')
    const comments = plan("SELECT id FROM comments WHERE user_id = 'fan' ORDER BY id DESC LIMIT 21")
    expect(comments).toContain('comments_user_idx')
    expect(comments).not.toContain('TEMP B-TREE')
  })

  it('an object takes its likes with it (each table its own type); an account takes its likes and its rows\' likes', () => {
    for (const table of ['maps', 'projects', 'folders']) like.run('fan', table, 1, now)
    db.prepare('DELETE FROM maps WHERE id = 1').run()
    expect(count("object_type = 'maps'")).toBe(0)
    expect(count()).toBe(4)
    db.prepare("DELETE FROM user WHERE id = 'fan'").run()
    expect(count()).toBe(1)
    db.prepare("DELETE FROM user WHERE id = 'owner'").run()
    expect(count()).toBe(0)
  })
})
