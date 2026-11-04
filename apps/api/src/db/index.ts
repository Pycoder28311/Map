import { drizzle } from 'drizzle-orm/d1'
import type { Bindings } from '../bindings'
import * as schema from './schema'

const cache = new WeakMap<object, ReturnType<typeof create>>()
const create = (env: Bindings) => drizzle(env.DB, { schema })

/** Drizzle on D1, created once per Worker instance */
export const getDb = (env: Bindings) => {
  let db = cache.get(env)
  if (!db) {
    db = create(env)
    cache.set(env, db)
  }
  return db
}

export type Db = ReturnType<typeof getDb>
