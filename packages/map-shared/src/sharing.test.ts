import { describe, expect, it } from 'vitest'
import { DATA, EXPLORABLE, INVITABLE, SHAREABLE, TABLE_NAMES } from './data.config'
import { exploreFilter } from './explore'
import { followsFilter } from './follows'
import { invitationInput, invitationsFilter } from './invitations'
import { messageFilter, messageImport, messageInput, messageUpdate } from './messages'
import { rightsApply } from './rights'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const C = '00000000-0000-4000-8000-00000000000c'

describe('shared tables', () => {
  it('SHAREABLE lists exactly the tables with share: true', () => {
    expect([...SHAREABLE]).toEqual(TABLE_NAMES.filter((name) => (DATA[name] as { share?: true }).share))
  })
  it('an update of a shared table takes baseVersion; its input and other tables do not', () => {
    expect(DATA.notes.update.parse({ title: 'x', baseVersion: 3 })).toEqual({ title: 'x', baseVersion: 3 })
    expect(DATA.notes.update.safeParse({ baseVersion: -1 }).success).toBe(false)
    expect(DATA.notes.input.parse({ title: 'x', baseVersion: 3 })).toEqual({ title: 'x' })
    expect(DATA.layouts.update.parse({ baseVersion: 3 })).toEqual({})
  })
  it('never takes visibility, version or editedBy from a client', () => {
    expect(DATA.articles.update.parse({ visibility: 'public', version: 9, editedBy: 'x' })).toEqual({})
  })
})

describe('rightsApply', () => {
  const base = { objectType: 'notes', objectId: A }
  it('defaults the list to empty', () => {
    expect(rightsApply.parse(base)).toEqual({ ...base, remove: [] })
  })
  it('adds nobody: people come only by an accepted invitation', () => {
    expect(rightsApply.parse({ ...base, set: [{ userId: 'a', role: 'reader' }] })).toEqual({ ...base, remove: [] })
  })
  it('refuses tables that are not shareable', () => {
    expect(rightsApply.safeParse({ ...base, objectType: 'layouts' }).success).toBe(false)
  })
})

describe('invitations', () => {
  const base = { type: 'collaboration', recipientId: 'u2', objectType: 'articles', objectId: A, payload: { role: 'editor' } }
  it('INVITABLE is shareable, with maps and without notes', () => {
    for (const name of INVITABLE) expect(SHAREABLE).toContain(name)
    expect(INVITABLE).toContain('maps')
    expect(INVITABLE).not.toContain('notes')
  })
  it('takes a collaboration with a role', () => {
    expect(invitationInput.parse(base)).toEqual(base)
    expect(invitationInput.safeParse({ ...base, payload: { role: 'admin' } }).success).toBe(false)
    expect(invitationInput.safeParse({ ...base, type: 'party' }).success).toBe(false)
  })
  it('refuses notes and tables that are not shareable', () => {
    expect(invitationInput.safeParse({ ...base, objectType: 'notes' }).success).toBe(false)
    expect(invitationInput.safeParse({ ...base, objectType: 'layouts' }).success).toBe(false)
  })
  it('a filter names a box; an item needs its type', () => {
    expect(invitationsFilter.parse({ box: 'inbox' })).toEqual({ box: 'inbox' })
    expect(invitationsFilter.parse({ box: 'sent', objectType: 'maps', objectId: A, status: 'pending' })).toEqual({ box: 'sent', objectType: 'maps', objectId: A, status: 'pending' })
    expect(invitationsFilter.safeParse({ box: 'sent', objectId: A }).success).toBe(false)
    expect(invitationsFilter.safeParse({ box: 'outbox' }).success).toBe(false)
  })
})

describe('follows', () => {
  it('a list names its direction', () => {
    expect(followsFilter.parse({ direction: 'followers' })).toEqual({ direction: 'followers' })
    expect(followsFilter.safeParse({ direction: 'friends' }).success).toBe(false)
  })
})

describe('messages', () => {
  it('needs a title or a text', () => {
    expect(messageInput.safeParse({ articleId: A }).success).toBe(false)
    expect(messageInput.safeParse({ articleId: A, title: '   ' }).success).toBe(false)
    expect(messageInput.parse({ articleId: A, content: 'hi' })).toEqual({ articleId: A, title: '', content: 'hi' })
  })
  it('limits the title and the text', () => {
    expect(messageInput.safeParse({ articleId: A, title: 'x'.repeat(101) }).success).toBe(false)
    expect(messageInput.safeParse({ articleId: A, content: 'x'.repeat(2001) }).success).toBe(false)
  })
  it('an update cannot empty both', () => {
    expect(messageUpdate.safeParse({ title: '', content: '' }).success).toBe(false)
    expect(messageUpdate.parse({ title: '' })).toEqual({ title: '' })
    expect(messageUpdate.parse({ done: true })).toEqual({ done: true })
  })
  it('reads the excluded ids of a filter', () => {
    expect(messageFilter.parse({ articleId: A, exclude: `${C},${B},${C}` })).toEqual({ articleId: A, exclude: [C, B] })
    expect(messageFilter.parse({ articleId: A })).toEqual({ articleId: A, exclude: [] })
    expect(messageFilter.safeParse({ articleId: A, exclude: `${B},x` }).success).toBe(false)
  })
  it('imports between 1 and 50 old messages', () => {
    expect(messageImport.safeParse({ articleId: A, items: [] }).success).toBe(false)
    expect(messageImport.parse({ articleId: A, items: [{ title: 't' }] })).toEqual({ articleId: A, items: [{ title: 't', content: '' }] })
  })
})

describe('explore', () => {
  it('EXPLORABLE is exactly the tables with explore: true, each shareable, without notes', () => {
    expect([...EXPLORABLE].sort()).toEqual(TABLE_NAMES.filter((n) => (DATA[n] as { explore?: true }).explore).sort())
    for (const name of EXPLORABLE) expect(SHAREABLE).toContain(name)
    expect(EXPLORABLE).not.toContain('notes')
  })
  it('a search is trimmed and cut; empty is none; a type is one of them', () => {
    expect(exploreFilter.parse({ q: '  light ' })).toEqual({ q: 'light' })
    expect(exploreFilter.parse({ q: '   ' })).toEqual({})
    expect(exploreFilter.parse({ q: 'x'.repeat(150) }).q).toHaveLength(100)
    expect(exploreFilter.parse({ type: 'maps' })).toEqual({ type: 'maps' })
    expect(exploreFilter.safeParse({ type: 'notes' }).success).toBe(false)
  })
})
