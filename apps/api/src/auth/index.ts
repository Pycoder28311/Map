import { betterAuth } from 'better-auth'
import { waitUntil } from 'cloudflare:workers'
import type { Bindings } from '../bindings'
import { getDb } from '../db'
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
      // Map: uploads are still images in the shared bucket (BUCKET), which account deletion has never touched. BackendFormat's
      // deleteUserFiles (the FILES bucket's bytes) comes with the files of docs/plans/50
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
