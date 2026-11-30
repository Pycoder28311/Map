// Uploads (apps/api/src/routes/files.ts). The quick checks here are only feedback before sending:
// the API checks the bytes, the size and the per-user limit again.
import { detectFileType, FILE_HEADER_BYTES, formatBytes, maxFileBytes, type FileKind, type UploadedFile } from '@backendformat/shared'
import type { Result } from './use-action'
import { texts } from './texts'

type ApiError = NonNullable<Result['error']>
const fail = (message: string, code?: string) => ({ data: null, error: { message, code } as ApiError })

/**
 * Uploads one file. `kind` limits what is accepted ('any' = image or document). Returns the stored
 * file (its `key` is what a table saves, see fileKeySchema; `url` is only for showing it) or an error with a readable message.
 */
export async function uploadFile(file: File, kind: FileKind | 'any' = 'any'): Promise<{ data: UploadedFile | null; error: ApiError | null }> {
  const type = detectFileType(new Uint8Array(await file.slice(0, FILE_HEADER_BYTES).arrayBuffer()))
  if (!type || (kind !== 'any' && type.kind !== kind)) {
    const f = texts.files
    return fail(kind === 'document' ? f.chooseDocument : kind === 'image' ? f.chooseImage : f.chooseAny, 'UNSUPPORTED_FILE_TYPE')
  }
  if (file.size > maxFileBytes(type.kind)) return fail(texts.files.tooLarge(formatBytes(maxFileBytes(type.kind))), 'FILE_TOO_LARGE')
  const form = new FormData()
  form.append('file', file)
  try {
    const res = await fetch('/api/files', { method: 'POST', body: form, credentials: 'same-origin' })
    const body = (await res.json().catch(() => null)) as (UploadedFile & ApiError) | null
    if (!res.ok) return fail((body?.code && texts.errors.byCode[body.code]) || body?.message || texts.files.failed, body?.code)
    return { data: body as UploadedFile, error: null }
  } catch {
    return fail(texts.errors.network)
  }
}
