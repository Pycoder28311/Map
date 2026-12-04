// Uploaded files: which types are accepted and how they are recognised. Used by the API (the judge)
// and by the website (quick feedback before uploading). Limits: site.uploads in ./site.ts.
import { z } from 'zod'
import { site } from './site'
import { messages } from './messages'

export type FileKind = 'image' | 'document'

/**
 * The accepted types, recognised by their first bytes ("magic numbers"), never by the file name or
 * the type the browser claims. No SVG (it can carry scripts) and no Office files (zip archives that
 * can hold anything). To accept another type, add its signature here.
 */
const SIGNATURES: { kind: FileKind; contentType: string; ext: string; matches: (b: Uint8Array) => boolean }[] = [
  { kind: 'image', contentType: 'image/jpeg', ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    kind: 'image',
    contentType: 'image/png',
    ext: 'png',
    matches: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  },
  {
    kind: 'image',
    contentType: 'image/webp',
    ext: 'webp',
    matches: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP',
  },
  { kind: 'image', contentType: 'image/gif', ext: 'gif', matches: (b) => ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a' },
  { kind: 'document', contentType: 'application/pdf', ext: 'pdf', matches: (b) => ascii(b, 0, 5) === '%PDF-' },
]

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to))

/** How many first bytes detectFileType needs */
export const FILE_HEADER_BYTES = 16

/** The largest accepted file of a kind, in bytes (0: that kind is not accepted at all) */
export const maxFileBytes = (kind: FileKind): number =>
  kind === 'image' ? site.uploads.imageMaxBytes : site.uploads.documentMaxBytes

/** The types this site accepts: those of every kind whose largest size isn't 0 */
const ACCEPTED = SIGNATURES.filter((s) => maxFileBytes(s.kind) > 0)

/** The file's real type from its first bytes, or null when it isn't an accepted type */
export function detectFileType(firstBytes: Uint8Array): { kind: FileKind; contentType: string; ext: string } | null {
  const s = ACCEPTED.find((sig) => sig.matches(firstBytes))
  return s ? { kind: s.kind, contentType: s.contentType, ext: s.ext } : null
}

/** What an upload of another type is told (415) */
export const ACCEPTED_TYPES_TEXT = maxFileBytes('document') > 0 ? 'Only JPEG, PNG, WebP or GIF images and PDF documents.' : 'Only JPEG, PNG, WebP or GIF images.'

/** For <input type="file" accept>: only a hint for the file picker; the API checks the bytes */
export const FILE_ACCEPT: Record<FileKind | 'any', string> = {
  image: ACCEPTED.filter((s) => s.kind === 'image').map((s) => s.contentType).join(','),
  document: ACCEPTED.filter((s) => s.kind === 'document').map((s) => s.contentType).join(','),
  any: ACCEPTED.map((s) => s.contentType).join(','),
}

/**
 * A stored file's key: "<random uuid>.<ext>", e.g. "6f1c…e2.jpg". It is the file's name in R2 and the
 * last part of its address; the extension lets Cloudflare's CDN cache it by default.
 */
export const FILE_KEY_PATTERN = new RegExp(
  `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(${SIGNATURES.map((s) => s.ext).join('|')})$`,
)

/**
 * A table column that points to an uploaded file (e.g. a product's photo): its KEY, never a link.
 * The address is built when shown (fileUrl on the website), so moving the files to another domain
 * changes no data.
 */
export const fileKeySchema = z.string().regex(FILE_KEY_PATTERN, messages.uploadFile)

/** The key of a stored file from its id and type */
export function fileKey(id: string, contentType: string): string {
  const sig = SIGNATURES.find((s) => s.contentType === contentType)
  if (!sig) throw new Error(`fileKey: unknown type ${contentType}`)
  return `${id}.${sig.ext}`
}

/** A file's address: `filesUrl` (the public config's, e.g. https://files.example.com or /api/files) + key */
export const fileUrl = (filesUrl: string, key: string) => `${filesUrl}/${key}`

/** What POST /api/files answers, and each item of GET /api/files */
export type UploadedFile = {
  id: string
  /** What a table column keeps (fileKeySchema) */
  key: string
  /** Its address now: show it, never store it */
  url: string
  kind: FileKind
  contentType: string
  size: number
  name: string
  createdAt: string
}

/** Readable size, e.g. "2.4 MB" */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
