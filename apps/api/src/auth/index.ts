import { fileKey } from '@backendformat/shared'
import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import type { Bindings } from '../bindings'
import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { file } from '../db/schema'
import { getConfig } from '../lib/config'
import { getEnv } from '../lib/env'
import { authOptions } from './options'

const create = (env: Bindings) =>
  betterAuth({
    ...authOptions({
      config: getConfig(env),
      db: getDb(env),
      background: waitUntil,
      emailLimit: async (key) => (await env.AUTH_EMAIL.limit({ key })).success,
      // the account's uploads: their rows go with the account (cascade), their bytes here
      deleteUserFiles: async (userId) => {
        if (!env.FILES) return
        const rows = await getDb(env).select({ id: file.id, contentType: file.contentType }).from(file).where(eq(file.userId, userId))
        const keys = rows.map((r) => fileKey(r.id, r.contentType))
        for (let i = 0; i < keys.length; i += 1000) await env.FILES.delete(keys.slice(i, i + 1000))
      },
    }),
    secret: getEnv(env).BETTER_AUTH_SECRET,
  })

export type Auth = ReturnType<typeof create>
export type SessionUser = Auth['$Infer']['Session']['user']
export type SessionData = Auth['$Infer']['Session']['session']

const cache = new WeakMap<object, Auth>()

/**
 * Better Auth for this Worker instance. Built once and reused (the bindings don't change between
 * requests of the same instance) instead of on every request: less CPU per request.
 */
export function getAuth(env: Bindings): Auth {
  let auth = cache.get(env)
  if (!auth) {
    auth = create(env)
    cache.set(env, auth)
  }
  return auth
}
