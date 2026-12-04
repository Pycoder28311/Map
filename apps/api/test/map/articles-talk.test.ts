// An article's messages, their replies and its comments on database v2 (docs/plans/50): the cases of the old messages and comments
// repo tests, through the real Worker
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { give, json, make, person, remove, type Page, type Person, type Row } from './helpers'

type Can = Record<string, boolean>

/** An article of `owner` with an editor and a reader */
async function team() {
  const owner = await person('Owner')
  const editor = await person('Editor')
  const reader = await person('Reader')
  const stranger = await person('Stranger')
  const article = await make(owner, 'articles', { title: 'A', autolinkers: [] })
  await give(owner, 'articles', article.id, editor, 'editor')
  await give(owner, 'articles', article.id, reader, 'reader')
  return { owner, editor, reader, stranger, article }
}

const message = (p: Person, articleId: string, body: Record<string, unknown> = { title: 't', content: 'c' }) =>
  p.post('/api/messages', { articleId, ...body })
const patchOf = (p: Person, path: string, body: Record<string, unknown>) => p.fetch(path, { method: 'PATCH', json: body })
const del = (p: Person, path: string) => p.fetch(path, { method: 'DELETE' })
const deleteAccount = (p: Person) => env.DB.prepare('DELETE FROM user WHERE id = ?').bind(p.userId).run()

describe('messages', () => {
  it('the owner and editors write them; readers and strangers cannot', async () => {
    const { owner, editor, reader, stranger, article } = await team()
    expect((await message(owner, article.id)).status).toBe(201)
    expect((await message(editor, article.id)).status).toBe(201)
    expect((await message(reader, article.id)).status).toBe(404)
    expect((await message(stranger, article.id)).status).toBe(404)
    expect((await message(owner, article.id, { title: ' ', content: ' ' })).status).toBe(400)
  })

  it('everyone who can read the article reads one; others get nothing', async () => {
    const { owner, reader, stranger, article } = await team()
    const m = await json<Row>(await message(owner, article.id))
    const read = await json<Row>(await reader.fetch(`/api/messages/${m.id}`))
    expect(read).toMatchObject({ id: m.id, articleId: article.id, title: 't', author: { name: 'Owner' }, replies: [], repliesCursor: null })
    expect(read.can).toEqual({ edit: false, done: false, remove: false, reply: false })
    expect((await stranger.fetch(`/api/messages/${m.id}`)).status).toBe(404)
  })

  it('only its author edits its text; editors, the owner and the author mark it Done and undo it', async () => {
    const { owner, editor, reader, article } = await team()
    const m = await json<Row>(await message(editor, article.id))
    expect((await patchOf(owner, `/api/messages/${m.id}`, { title: 'x' })).status).toBe(403)
    expect((await patchOf(reader, `/api/messages/${m.id}`, { done: true })).status).toBe(403)
    expect(await json(await patchOf(editor, `/api/messages/${m.id}`, { title: 'new' }))).toMatchObject({ title: 'new' })
    expect(await json(await patchOf(owner, `/api/messages/${m.id}`, { done: true }))).toMatchObject({ done: true })
    expect(await json(await patchOf(editor, `/api/messages/${m.id}`, { done: false }))).toMatchObject({ done: false, doneAt: null })
  })

  it('an edit never leaves it without both title and text', async () => {
    const { owner, article } = await team()
    const m = await json<Row>(await message(owner, article.id, { title: '', content: 'only text' }))
    const res = await patchOf(owner, `/api/messages/${m.id}`, { content: '  ' })
    expect(res.status).toBe(400)
  })

  it('an author who lost edit access can no longer edit it, but can still mark it Done or delete it', async () => {
    const { owner, editor, article } = await team()
    const m = await json<Row>(await message(editor, article.id))
    await env.DB.prepare("UPDATE object_right SET role = 'reader' WHERE row_id = ? AND user_id = ?").bind(article.id, editor.userId).run()
    expect((await patchOf(editor, `/api/messages/${m.id}`, { title: 'x' })).status).toBe(403)
    expect((await patchOf(editor, `/api/messages/${m.id}`, { done: true })).status).toBe(200)
    expect((await del(editor, `/api/messages/${m.id}`)).status).toBe(204)
    expect((await owner.fetch(`/api/messages/${m.id}`)).status).toBe(404)
  })

  it("deleting: its author and the article's owner; not the other editors, nor readers", async () => {
    const { owner, editor, reader, article } = await team()
    const a = await json<Row>(await message(owner, article.id))
    const b = await json<Row>(await message(owner, article.id))
    expect((await del(editor, `/api/messages/${a.id}`)).status).toBe(403)
    expect((await del(reader, `/api/messages/${a.id}`)).status).toBe(403)
    expect((await del(owner, `/api/messages/${a.id}`)).status).toBe(204)
    const mine = await json<Row>(await message(editor, article.id))
    expect((await del(owner, `/api/messages/${mine.id}`)).status).toBe(204)
    expect((await owner.fetch(`/api/messages/${b.id}`)).status).toBe(200)
  })

  it('"Not in the text": the article\'s messages but the given ids, newest first, a page at a time; editors only', async () => {
    const { owner, editor, reader, article } = await team()
    const ids: string[] = []
    for (let i = 0; i < 4; i++) {
      ids.push((await json<Row>(await message(owner, article.id, { title: `m${i}` }))).id)
      await new Promise((r) => setTimeout(r, 2))
    }
    const first = await json<Page>(await editor.fetch(`/api/messages?articleId=${article.id}&exclude=${ids[2]}&limit=2`))
    expect(first.items.map((m) => m.title)).toEqual(['m3', 'm1'])
    const second = await json<Page>(await editor.fetch(`/api/messages?articleId=${article.id}&exclude=${ids[2]}&limit=2&cursor=${first.nextCursor}`))
    expect(second.items.map((m) => m.title)).toEqual(['m0'])
    expect(second.nextCursor).toBeNull()
    expect((await reader.fetch(`/api/messages?articleId=${article.id}`)).status).toBe(404)
  })

  it('a deleted author shows as nobody; a deleted article takes its messages', async () => {
    const { owner, editor, article } = await team()
    const m = await json<Row>(await message(editor, article.id))
    await deleteAccount(editor)
    expect((await json<Row>(await owner.fetch(`/api/messages/${m.id}`))).author).toBeNull()
    await remove(owner, 'articles', article.id)
    const left = await env.DB.prepare('SELECT count(*) AS n FROM messages WHERE article_id = ?').bind(article.id).first<{ n: number }>()
    expect(left?.n).toBe(0)
  })

  it("a message of an article in the Trash is its owner's only", async () => {
    const { owner, editor, article } = await team()
    const m = await json<Row>(await message(editor, article.id))
    await patchOf(owner, `/api/articles/${article.id}`, { archived: true })
    expect((await editor.fetch(`/api/messages/${m.id}`)).status).toBe(404)
    expect((await owner.fetch(`/api/messages/${m.id}`)).status).toBe(200)
  })

  it("imports old messages in their order, editors only; stays within D1's 100 variables (50 at once, 300 ids left out)", async () => {
    const { editor, reader, article } = await team()
    const items = Array.from({ length: 50 }, (_, i) => ({ title: `old ${i}`, content: 'text' }))
    const res = await editor.post('/api/messages/import', { articleId: article.id, items })
    expect(res.status).toBe(201)
    const made = await json<Row[]>(res)
    expect(made.map((m) => m.title)).toEqual(items.map((i) => i.title))
    expect((await reader.post('/api/messages/import', { articleId: article.id, items: items.slice(0, 1) })).status).toBe(404)
    const exclude = [...made.map((m) => m.id), ...Array.from({ length: 250 }, () => crypto.randomUUID())].join(',')
    const page = await json<Page>(await editor.fetch(`/api/messages?articleId=${article.id}&exclude=${exclude}`))
    expect(page.items).toEqual([])
  })
})

describe('message replies', () => {
  it('editors and the owner write them; readers read them, and cannot write', async () => {
    const { owner, editor, reader, article } = await team()
    const m = await json<Row>(await message(owner, article.id))
    expect((await editor.post('/api/message-replies', { messageId: m.id, content: 'yes' })).status).toBe(201)
    expect((await owner.post('/api/message-replies', { messageId: m.id, content: 'ok' })).status).toBe(201)
    expect((await reader.post('/api/message-replies', { messageId: m.id, content: 'no' })).status).toBe(403)
    const read = await json<Row>(await reader.fetch(`/api/messages/${m.id}`))
    expect((read.replies as Row[]).map((r) => r.content)).toEqual(['ok', 'yes'])
  })

  it('come with the message, the newest 20 first; the earlier ones a page at a time', async () => {
    const { owner, article } = await team()
    const m = await json<Row>(await message(owner, article.id))
    for (let i = 0; i < 22; i++) {
      await owner.post('/api/message-replies', { messageId: m.id, content: `r${i}` })
      await new Promise((r) => setTimeout(r, 1))
    }
    const opened = await json<Row>(await owner.fetch(`/api/messages/${m.id}`))
    const replies = opened.replies as Row[]
    expect(replies).toHaveLength(20)
    expect(replies[0]!.content).toBe('r21')
    const earlier = await json<Page>(await owner.fetch(`/api/message-replies?messageId=${m.id}&cursor=${opened.repliesCursor}`))
    expect(earlier.items.map((r) => r.content)).toEqual(['r1', 'r0'])
  })

  it('edited by its author while they edit the article; deleted by its author or the owner', async () => {
    const { owner, editor, article } = await team()
    const m = await json<Row>(await message(owner, article.id))
    const r = await json<Row>(await editor.post('/api/message-replies', { messageId: m.id, content: 'first' }))
    expect((await patchOf(owner, `/api/message-replies/${r.id}`, { content: 'x' })).status).toBe(403)
    expect(await json(await patchOf(editor, `/api/message-replies/${r.id}`, { content: 'second' }))).toMatchObject({ content: 'second' })
    expect((await del(owner, `/api/message-replies/${r.id}`)).status).toBe(204)
  })

  it('go with their message', async () => {
    const { owner, article } = await team()
    const m = await json<Row>(await message(owner, article.id))
    const r = await json<Row>(await owner.post('/api/message-replies', { messageId: m.id, content: 'r' }))
    await del(owner, `/api/messages/${m.id}`)
    expect((await owner.fetch(`/api/message-replies/${r.id}`)).status).toBe(404)
  })
})

const comment = (p: Person, articleId: string, content = 'hello', parentId?: string) => p.post('/api/comments', { articleId, content, ...(parentId ? { parentId } : {}) })

describe('comments', () => {
  it('every reader writes them; others cannot', async () => {
    const { reader, stranger, article } = await team()
    expect((await comment(reader, article.id)).status).toBe(201)
    expect((await comment(stranger, article.id)).status).toBe(404)
  })

  it("top comments newest first, a page at a time; a comment's replies oldest first", async () => {
    const { owner, reader, article } = await team()
    const tops: Row[] = []
    for (let i = 0; i < 3; i++) {
      tops.push(await json<Row>(await comment(owner, article.id, `top ${i}`)))
      await new Promise((r) => setTimeout(r, 2))
    }
    for (let i = 0; i < 3; i++) {
      await comment(reader, article.id, `reply ${i}`, tops[0]!.id)
      await new Promise((r) => setTimeout(r, 2))
    }
    const first = await json<Page>(await reader.fetch(`/api/comments?articleId=${article.id}&limit=2`))
    const second = await json<Page>(await reader.fetch(`/api/comments?articleId=${article.id}&limit=2&cursor=${first.nextCursor}`))
    expect([...first.items, ...second.items].map((c) => c.content)).toEqual(['top 2', 'top 1', 'top 0'])
    const r1 = await json<Page>(await reader.fetch(`/api/comments?articleId=${article.id}&parentId=${tops[0]!.id}&limit=2`))
    const r2 = await json<Page>(await reader.fetch(`/api/comments?articleId=${article.id}&parentId=${tops[0]!.id}&limit=2&cursor=${r1.nextCursor}`))
    expect([...r1.items, ...r2.items].map((c) => c.content)).toEqual(['reply 0', 'reply 1', 'reply 2'])
  })

  it("a reply's level comes from its parent; a reply to the last level goes under that comment's parent", async () => {
    const { owner, article } = await team()
    let parent = await json<Row>(await comment(owner, article.id, 'level 1'))
    for (let level = 2; level <= 5; level++) {
      parent = await json<Row>(await comment(owner, article.id, `level ${level}`, parent.id))
      expect(parent.depth).toBe(level)
    }
    const deeper = await json<Row>(await comment(owner, article.id, 'too deep', parent.id))
    expect(deeper).toMatchObject({ depth: 5, parentId: parent.parentId })
  })

  it('a parent of another article, or none, is refused and nothing is written', async () => {
    const { owner, article } = await team()
    const other = await make(owner, 'articles', { title: 'B', autolinkers: [] })
    const elsewhere = await json<Row>(await comment(owner, other.id))
    for (const parentId of [elsewhere.id, crypto.randomUUID()]) {
      const res = await comment(owner, article.id, 'x', parentId)
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ code: 'UNKNOWN_REFERENCE' })
    }
    expect((await json<Page>(await owner.fetch(`/api/comments?articleId=${article.id}`))).items).toEqual([])
  })

  it('the reply count goes up with a reply and down with its delete; deleting a comment takes every level under it', async () => {
    const { owner, article } = await team()
    const top = await json<Row>(await comment(owner, article.id))
    const reply = await json<Row>(await comment(owner, article.id, 'r', top.id))
    const deep = await json<Row>(await comment(owner, article.id, 'd', reply.id))
    expect((await json<Row>(await owner.fetch(`/api/comments/${top.id}`))).replyCount).toBe(1)
    expect((await del(owner, `/api/comments/${reply.id}`)).status).toBe(204)
    expect((await owner.fetch(`/api/comments/${deep.id}`)).status).toBe(404)
    const after = await json<Row>(await owner.fetch(`/api/comments/${top.id}`))
    expect(after).toMatchObject({ replyCount: 0, edited: false })
  })

  it('only its author edits it, and it then shows "edited"', async () => {
    const { owner, reader, article } = await team()
    const c = await json<Row>(await comment(reader, article.id))
    expect((await patchOf(owner, `/api/comments/${c.id}`, { content: 'x' })).status).toBe(403)
    await new Promise((r) => setTimeout(r, 2))
    expect(await json(await patchOf(reader, `/api/comments/${c.id}`, { content: 'new' }))).toMatchObject({ content: 'new', edited: true })
  })

  it("deleted by its author or the article's owner; not by another reader or an editor", async () => {
    const { owner, editor, reader, article } = await team()
    const c = await json<Row>(await comment(reader, article.id))
    expect((c.can as Can).remove).toBe(true)
    expect((await del(editor, `/api/comments/${c.id}`)).status).toBe(403)
    expect((await del(owner, `/api/comments/${c.id}`)).status).toBe(204)
  })

  it("someone who can no longer read the article can neither edit nor read them; the Trash makes them the owner's only", async () => {
    const { owner, reader, editor, article } = await team()
    const c = await json<Row>(await comment(reader, article.id))
    await env.DB.prepare('DELETE FROM object_right WHERE user_id = ?').bind(reader.userId).run()
    expect((await patchOf(reader, `/api/comments/${c.id}`, { content: 'x' })).status).toBe(404)
    expect((await reader.fetch(`/api/comments?articleId=${article.id}`)).status).toBe(404)
    await patchOf(owner, `/api/articles/${article.id}`, { archived: true })
    expect((await editor.fetch(`/api/comments/${c.id}`)).status).toBe(404)
    expect((await owner.fetch(`/api/comments/${c.id}`)).status).toBe(200)
  })

  it('a deleted account shows as nobody; a deleted article takes its comments', async () => {
    const { owner, reader, article } = await team()
    const c = await json<Row>(await comment(reader, article.id))
    await deleteAccount(reader)
    expect((await json<Row>(await owner.fetch(`/api/comments/${c.id}`))).author).toBeNull()
    await remove(owner, 'articles', article.id)
    expect((await owner.fetch(`/api/comments/${c.id}`)).status).toBe(404)
  })

  it('10 comments a minute per person: then 429', async () => {
    const { owner, article } = await team()
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await comment(owner, article.id, `c${i}`)).status)
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true)
    expect(statuses[10]).toBe(429)
  })
})
