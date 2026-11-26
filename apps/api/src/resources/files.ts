// The signed-in user's uploaded files, through the CRUD system: GET /api/files (their files, newest
// first) and DELETE /api/files/:id (also deletes the bytes in R2). Uploading and downloading are
// src/routes/files.ts.
import { z } from 'zod'
import { file } from '../db/schema'
import { getConfig } from '../lib/config'
import { defineResource } from '../lib/crud'
import { purge } from '../lib/crud/cache'

export const fileUrl = (id: string) => `/api/files/${id}`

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
  serialize: (row) => ({ ...row, url: fileUrl(row.id) }),
  hooks: {
    afterRemove: async (ctx, row) => {
      // the bytes, and the copies Cloudflare keeps (in every data center when CF_ZONE_ID is set;
      // otherwise copies elsewhere end after site.uploads.cacheSeconds — browsers keep theirs)
      await ctx.env.FILES?.delete(row.id)
      const url = new URL(fileUrl(row.id), getConfig(ctx.env).baseURL).toString()
      await purge([url], getConfig(ctx.env).purge, ctx.waitUntil)
    },
  },
})
