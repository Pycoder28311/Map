import { describe, expect, it } from 'vitest'
import { commentFilter, commentInput, invitationInput, invitationsFilter, messageFilter, messageImport, messageInput, rightsApply } from './index'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const C = '00000000-0000-4000-8000-00000000000c'

describe('social routes: every row id is a UUID', () => {
  it('rights: Apply takes a UUID, defaults the list to empty, adds nobody, refuses tables that are not shareable', () => {
    expect(rightsApply.parse({ objectType: 'notes', objectId: A })).toEqual({ objectType: 'notes', objectId: A, remove: [] })
    expect(rightsApply.parse({ objectType: 'notes', objectId: A, set: [{ userId: 'a', role: 'reader' }] })).toEqual({ objectType: 'notes', objectId: A, remove: [] })
    expect(rightsApply.safeParse({ objectType: 'notes', objectId: 1 }).success).toBe(false)
    expect(rightsApply.safeParse({ objectType: 'layouts', objectId: A }).success).toBe(false)
  })

  it('invitations: a collaboration about an item by its UUID; a filter of one item needs its type', () => {
    const base = { type: 'collaboration', recipientId: 'u2', objectType: 'articles', objectId: C, payload: { role: 'editor' } }
    expect(invitationInput.parse(base)).toEqual(base)
    expect(invitationInput.safeParse({ ...base, objectId: 3 }).success).toBe(false)
    expect(invitationInput.safeParse({ ...base, objectType: 'notes' }).success).toBe(false)
    expect(invitationsFilter.parse({ box: 'sent', objectType: 'maps', objectId: B })).toEqual({ box: 'sent', objectType: 'maps', objectId: B })
    expect(invitationsFilter.safeParse({ box: 'sent', objectId: B }).success).toBe(false)
  })

  it('messages: a title or a text; "Not in the text" reads a comma list of UUIDs, each once, any case', () => {
    expect(messageInput.safeParse({ articleId: A }).success).toBe(false)
    expect(messageInput.parse({ articleId: A, content: 'hi' })).toEqual({ articleId: A, title: '', content: 'hi' })
    expect(messageFilter.parse({ articleId: A, exclude: `${C},${B},${C.toUpperCase()}` })).toEqual({ articleId: A, exclude: [C, B] })
    expect(messageFilter.parse({ articleId: A })).toEqual({ articleId: A, exclude: [] })
    expect(messageFilter.safeParse({ articleId: A, exclude: `${B},x` }).success).toBe(false)
    expect(messageFilter.safeParse({ articleId: '4' }).success).toBe(false)
    expect(messageImport.safeParse({ articleId: A, items: [] }).success).toBe(false)
  })

  it('comments: an article and an optional parent, by UUID', () => {
    expect(commentInput.parse({ articleId: A, parentId: B, content: ' x ' })).toEqual({ articleId: A, parentId: B, content: 'x' })
    expect(commentInput.safeParse({ articleId: A, content: '  ' }).success).toBe(false)
    expect(commentFilter.safeParse({ articleId: '1' }).success).toBe(false)
  })
})
