// An article's messages (docs/plans/34): rows of their own, written by the article's editors on some of its words. The text keeps only
// the message's id in a link (`#mapl:k=msg&id=42`); the message is read when its words are clicked.
import { z } from 'zod'
import type { Author } from './common'
import { rowId } from './objects'

/** The longest title and text of a message */
export const MESSAGE_LIMITS = { title: 100, content: 2000 } as const
/** The most ids "Not in the text" can leave out, and the most old messages one import makes */
export const MESSAGE_EXCLUDE_MAX = 300
export const MESSAGE_IMPORT_MAX = 50

const title = z.string().trim().max(MESSAGE_LIMITS.title)
const content = z.string().max(MESSAGE_LIMITS.content)
const notEmpty = (v: { title?: string; content?: string }) => (v.title ?? '') !== '' || (v.content ?? '').trim() !== ''
const needsText = { message: 'Needs a title or a text', path: ['title'] }

/** POST /api/messages */
export const messageInput = z.object({ articleId: rowId, title: title.default(''), content: content.default('') }).refine(notEmpty, needsText)
export type MessageInput = z.input<typeof messageInput>

/** PATCH /api/messages/:id: the text (its author), or Done (its author and the article's editors) */
export const messageUpdate = z
  .object({ title: title.optional(), content: content.optional(), done: z.boolean().optional() })
  .refine((v) => v.title === undefined || v.content === undefined || notEmpty(v), needsText)
export type MessageUpdate = z.infer<typeof messageUpdate>

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
/** A comma list of ids in the query string (`<uuid>,<uuid>`) */
const idList = z
  .string()
  .max(MESSAGE_EXCLUDE_MAX * 37)
  .regex(new RegExp(`^(${UUID}(,${UUID})*)?$`))
  .transform((text) => (text ? [...new Set(text.toLowerCase().split(','))] : []))
  .refine((ids) => ids.length <= MESSAGE_EXCLUDE_MAX, { message: `At most ${MESSAGE_EXCLUDE_MAX} ids` })

/** GET /api/messages?articleId=&exclude=: the article's messages but those (the ones whose words are in the text): "Not in the text" */
export const messageFilter = z.object({ articleId: rowId, exclude: idList.default([]) })
export type MessageFilter = z.infer<typeof messageFilter>

/** POST /api/messages/import: the article's old messages (title and text in the link), made into rows at once, in this order */
export const messageImport = z.object({
  articleId: rowId,
  items: z
    .array(z.object({ title: title.default(''), content: content.default('') }).refine(notEmpty, needsText))
    .min(1)
    .max(MESSAGE_IMPORT_MAX),
})
export type MessageImport = z.input<typeof messageImport>

export type Message = {
  id: string
  articleId: string
  /** null: the author's account was deleted */
  author: Author | null
  title: string
  content: string
  done: boolean
  doneAt: string | null
  createdAt: string
  updatedAt: string
  /** Only in GET /api/messages/:id (docs/plans/37): its newest replies, newest first, and the cursor of the earlier ones */
  replies?: MessageReply[]
  repliesCursor?: string | null
  /** What the caller may do with it (the server decides). `reply`: write a reply under it (the article's editors and owner) */
  can: { edit: boolean; done: boolean; remove: boolean; reply: boolean }
}

/* ─────────────── Replies under a message (docs/plans/37): one flat list, written by the article's editors and owner ─────────────── */

/** The longest reply */
export const MESSAGE_REPLY_MAX = 2000
/** Replies read at once (with the message, and each "Earlier replies") */
export const MESSAGE_REPLIES_PAGE = 20

const replyContent = z.string().trim().min(1).max(MESSAGE_REPLY_MAX)

/** POST /api/message-replies */
export const messageReplyInput = z.object({ messageId: rowId, content: replyContent })
export type MessageReplyInput = z.input<typeof messageReplyInput>

/** PATCH /api/message-replies/:id: its text (its author, while they can edit the article) */
export const messageReplyUpdate = z.object({ content: replyContent })
export type MessageReplyUpdate = z.infer<typeof messageReplyUpdate>

/** GET /api/message-replies?messageId=&cursor=: a message's earlier replies, newest first */
export const messageReplyFilter = z.object({ messageId: rowId })
export type MessageReplyFilter = z.infer<typeof messageReplyFilter>

export type MessageReply = {
  id: string
  messageId: string
  /** null: the author's account was deleted */
  author: Author | null
  content: string
  createdAt: string
  updatedAt: string
  can: { edit: boolean; remove: boolean }
}
