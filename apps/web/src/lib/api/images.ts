import { detectFileType, FILE_HEADER_BYTES, formatBytes, maxFileBytes } from '@backendformat/shared'
import { texts } from '../texts'
import { request } from './client'

/** One stored file, as the server answers an upload (apps/api/src/routes/files.ts; `UploadedFile` of the shared package) */
type Stored = { id: string; key: string; url: string }

/**
 * Stores one picture and answers with its address, the only kind of picture rich text and an article's Info box keep (docs/plans/51).
 * Before sending, BackendFormat's quick checks (lib/files.ts: the type from the file's first bytes, the size; docs/plans/53) refuse
 * what the server would, with the same words; the server checks again. Through Map's request (the desktop app's bearer token)
 */
export async function uploadImage(file: File): Promise<string> {
  const type = detectFileType(new Uint8Array(await file.slice(0, FILE_HEADER_BYTES).arrayBuffer()))
  if (!type || type.kind !== 'image') throw new Error(texts.files.chooseImage)
  if (file.size > maxFileBytes('image')) throw new Error(texts.files.tooLarge(formatBytes(maxFileBytes('image'))))
  const body = new FormData()
  body.append('file', file)
  const stored = await request<Stored>('/api/files', { method: 'POST', body })
  return stored.url
}
