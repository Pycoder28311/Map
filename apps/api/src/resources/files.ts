// The signed-in user's uploaded files, through the CRUD system: GET /api/files (their files, newest
// first) and DELETE /api/files/:id (also deletes the bytes in R2). Uploading and the Worker's own
// file address are src/routes/files.ts.
import { fileKey, fileUrl } from '@backendformat/shared'
import { z } from 'zod'
import type { Bindings } from '../bindings'
import { file } from '../db/schema'
import { getConfig } from '../lib/config'
import { defineResource } from '../lib/crud'
import { purge } from '../lib/crud/cache'

/** A file's address on this deploy (FILES_PUBLIC_URL, or this site's /api/files) */
export const urlOf = (env: Bindings, key: string) => fileUrl(getConfig(env).filesUrl ?? '/api/files', key)

/** Every address Cloudflare may hold a copy of: the Worker's (Cache API) and the bucket's domain (CDN) */
export function cachedAddresses(env: Bindings, key: string) {
  const config = getConfig(env)
  return [...new Set([fileUrl(`${config.baseURL}/api/files`, key), ...(config.filesUrl ? [fileUrl(config.filesUrl, key)] : [])])]
}

const nothing = z.object({}).strict() // files are created by uploading, never changed

export const files = defineResource({
  name: 'files',
  table: file,
  access: 'owner',
  operations: ['list', 'remove'],
  create: nothing,
  update: nothing,
  columns: {
    id: file.id,
    kind: file.kind,
    contentType: file.contentType,
    size: file.size,
    name: file.name,
    createdAt: file.createdAt,
  },
  serialize: (row, ctx) => {
    const key = fileKey(row.id, row.contentType)
    return { ...row, key, url: urlOf(ctx.env, key) }
  },
  hooks: {
    afterRemove: async (ctx, row) => {
      // the bytes, and the copies Cloudflare keeps: right away in this data center, in every data
      // center with CF_ZONE_ID + CF_PURGE_TOKEN; otherwise copies elsewhere end after
      // site.cache.filesSeconds (browsers keep theirs: a deleted file's address may still show)
      const key = fileKey(row.id, row.contentType)
      await ctx.env.FILES?.delete(key)
      await purge(cachedAddresses(ctx.env, key), getConfig(ctx.env).purge, ctx.waitUntil)
    },
  },
})
