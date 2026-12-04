import { request } from './client'

/** One stored file, as the server answers an upload (apps/api/src/routes/files.ts; `UploadedFile` of the shared package) */
type Stored = { id: string; key: string; url: string }

/**
 * Stores one picture (the server checks its type from its bytes and its size: site.uploads) and answers with its address, the only kind
 * of picture rich text and an article's Info box keep (docs/plans/51)
 */
export async function uploadImage(file: File): Promise<string> {
  const body = new FormData()
  body.append('file', file)
  const stored = await request<Stored>('/api/files', { method: 'POST', body })
  return stored.url
}
