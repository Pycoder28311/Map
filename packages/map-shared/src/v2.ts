// What the API takes and answers for sharing, people and an article's talk on database v2 (docs/plans/50): the same shapes as
// rights.ts, follows.ts, invitations.ts, messages.ts, comments.ts and explore.ts, with every row id a UUID (text). The API uses
// these (@map/shared/v2); the app still uses the number-id ones until its data layer moves to database v2 (docs/plans/51), which
// then makes these the only ones. Only what has an id is here; everything else is imported from those files.
import { z } from 'zod'
import type { Author } from './common'
import { INVITABLE, SHAREABLE, type ExplorableName, type InvitableName } from './data.config'
import { INVITATION_PAYLOADS, INVITATION_STATUSES, INVITATION_TYPES, type CollaborationPayload, type InvitationStatus, type InvitationType } from './invitations'
import { COMMENT_MAX } from './comments'
import { MESSAGE_IMPORT_MAX, MESSAGE_LIMITS, MESSAGE_REPLY_MAX } from './messages'
import { rowId } from './objects'
import { RIGHTS_CHANGE_MAX, VISIBILITIES, type ItemAccess, type Role } from './rights'

// ── Sharing (rights.ts) ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const userRef = z.string().min(1).max(100)

/** POST /api/object-rights/apply: the visibility (when it changes) and the people taken out */
export const rightsApply = z.object({
  objectType: z.enum(SHAREABLE),
  objectId: rowId,
  visibility: z.enum(VISIBILITIES).optional(),
  remove: z.array(userRef).max(RIGHTS_CHANGE_MAX).default([]),
})
export type RightsApply = z.infer<typeof rightsApply>

/** GET /api/object-rights?objectType=&objectId=: the people of one row (its creator or one of its collaborators asks) */
export const rightsFilter = z.object({ objectType: z.enum(SHAREABLE), objectId: rowId })

/** A person allowed on a row */
export type Right = { id: string; user: Author; role: Role }
/** A row's people as its collaborators see them: the creator first (no right of their own: `id` null, role `owner`), then the others */
export type Collaborator = { id: string | null; user: Author; role: ItemAccess }
/** A row's sharing, as its owner sees it (after an Apply) */
export type Sharing = { visibility: (typeof VISIBILITIES)[number]; rights: Right[] }

/** A row shared with the caller ("Shared with me") */
export type SharedItem = {
  /** The right's id */
  id: string
  objectType: (typeof SHAREABLE)[number]
  objectId: string
  title: string
  role: Role
  owner: { name: string } | null
}

// ── Follows (follows.ts: the schemas take user ids, which were text already) ───────────────────────────────────────────────────

/** One person of a list: the follow's id, the other person, since when, and whether it goes back the other way too */
export type FollowItem = { id: string; user: Author; since: string; mutual: boolean }
/** The follow between the caller and one person, as POST answers it */
export type Follow = { id: string; followerId: string; followeeId: string; since: string }

// ── Invitations (invitations.ts) ─────────────────────────────────────────────────────────────────────────────────────────────────

/** POST /api/invitations: one kind at a time (a union on `type`) */
export const invitationInput = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('collaboration'),
    recipientId: userRef,
    objectType: z.enum(INVITABLE),
    objectId: rowId,
    payload: INVITATION_PAYLOADS.collaboration,
  }),
])
export type InvitationInput = z.infer<typeof invitationInput>

/** GET /api/invitations: my inbox, or the ones I sent (optionally for one item) */
export const invitationsFilter = z
  .object({
    box: z.enum(['inbox', 'sent']),
    status: z.enum(INVITATION_STATUSES).optional(),
    type: z.enum(INVITATION_TYPES).optional(),
    objectType: z.enum(INVITABLE).optional(),
    objectId: rowId.optional(),
  })
  .refine((f) => f.objectId === undefined || f.objectType !== undefined, { message: 'objectId needs objectType', path: ['objectId'] })

/** One invitation as both people see it */
export type InvitationItem = {
  id: string
  type: InvitationType
  status: InvitationStatus
  createdAt: string
  answeredAt: string | null
  from: Author
  to: Author
  /** What it is about: its title as it is now ('' when untitled); null for kinds about no item */
  object: { type: InvitableName; id: string; title: string } | null
  payload: CollaborationPayload
}

// ── An article's messages and their replies (messages.ts) ────────────────────────────────────────────────────────────────────────

const title = z.string().trim().max(MESSAGE_LIMITS.title)
const content = z.string().max(MESSAGE_LIMITS.content)
const notEmpty = (v: { title?: string; content?: string }) => (v.title ?? '') !== '' || (v.content ?? '').trim() !== ''
const needsText = { message: 'Needs a title or a text', path: ['title'] }

/** The most ids "Not in the text" can leave out (300 UUIDs keep the address under 12 KB: Cloudflare refuses addresses over 16 KB) */
export const MESSAGE_EXCLUDE_MAX = 300

/** POST /api/messages */
export const messageInput = z.object({ articleId: rowId, title: title.default(''), content: content.default('') }).refine(notEmpty, needsText)

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
/** A comma list of ids in the query string (`<uuid>,<uuid>`) */
const idList = z
  .string()
  .max(MESSAGE_EXCLUDE_MAX * 37)
  .regex(new RegExp(`^(${UUID}(,${UUID})*)?$`))
  .transform((text) => (text ? [...new Set(text.toLowerCase().split(','))] : []))
  .refine((ids) => ids.length <= MESSAGE_EXCLUDE_MAX, { message: `At most ${MESSAGE_EXCLUDE_MAX} ids` })

/** GET /api/messages?articleId=&exclude=: the article's messages but those: "Not in the text" */
export const messageFilter = z.object({ articleId: rowId, exclude: idList.default([]) })

/** POST /api/messages/import: the article's old messages, made into rows at once, in this order */
export const messageImport = z.object({
  articleId: rowId,
  items: z
    .array(z.object({ title: title.default(''), content: content.default('') }).refine(notEmpty, needsText))
    .min(1)
    .max(MESSAGE_IMPORT_MAX),
})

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
  /** Only in GET /api/messages/:id: its newest replies, newest first, and the cursor of the earlier ones */
  replies?: MessageReply[]
  repliesCursor?: string | null
  can: { edit: boolean; done: boolean; remove: boolean; reply: boolean }
}

const replyContent = z.string().trim().min(1).max(MESSAGE_REPLY_MAX)

/** POST /api/message-replies */
export const messageReplyInput = z.object({ messageId: rowId, content: replyContent })
/** GET /api/message-replies?messageId=&cursor= */
export const messageReplyFilter = z.object({ messageId: rowId })

export type MessageReply = {
  id: string
  messageId: string
  author: Author | null
  content: string
  createdAt: string
  updatedAt: string
  can: { edit: boolean; remove: boolean }
}

// ── Comments (comments.ts) ───────────────────────────────────────────────────────────────────────────────────────────────────────

const commentContent = z.string().trim().min(1).max(COMMENT_MAX)

/** POST /api/comments: a top comment, or a reply (`parentId`) */
export const commentInput = z.object({ articleId: rowId, parentId: rowId.optional(), content: commentContent })
/** GET /api/comments?articleId=: the top comments, newest first; with `parentId`: that comment's replies, oldest first */
export const commentFilter = z.object({ articleId: rowId, parentId: rowId.optional() })

export type Comment = {
  id: string
  articleId: string
  /** null: a top comment */
  parentId: string | null
  depth: number
  author: Author | null
  content: string
  replyCount: number
  createdAt: string
  updatedAt: string
  edited: boolean
  can: { edit: boolean; remove: boolean }
}

// ── Explore (explore.ts: its filter has no id) ───────────────────────────────────────────────────────────────────────────────────

export type ExploreItem = {
  type: ExplorableName
  id: string
  title: string
  preview: string
  createdAt: string
  owner: Author
  mine: boolean
}
