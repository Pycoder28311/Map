import { isActiveAdmin } from '@backendformat/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono, type Context, type MiddlewareHandler, type Schema } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { every } from 'hono/combine'
import type { z } from 'zod'
import { getConfig } from '../config'
import { errorBody } from '../errors'
import { optionalAuth, type AppEnv } from '../../middleware/auth'
import { affectedKeys, itemCacheKey, listCacheKey, purge, readCache, writeCache } from './cache'
import type { AnyResource, CrudCtx, Operation, OpsOf, Resource } from './define'
import { validationError } from './errors'
import type { Page } from './pagination'
import * as repo from './repo'
import { crudDb } from './stats'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OutOf<R> = R extends Resource<any, any, any, any, any, infer O, any> ? O : never
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CreateOf<R> = R extends Resource<any, infer C, any, any, any, any, any> ? C : never
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UpdateOf<R> = R extends Resource<any, any, infer U, any, any, any, any> ? U : never
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SchemaOf<H> = H extends Hono<any, infer S, any> ? S : never
type UnionToIntersection<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void ? I : never
type AsSchema<S> = S extends Schema ? S : never

const passthrough: MiddlewareHandler<AppEnv> = async (_c, next) => next()

/**
 * Loads the session — except for requests answered from the shared cache: those are computed as an
 * anonymous visitor (identical for everyone, nothing user-specific can leak) and skip the session read.
 */
const sessionUnless = (isCached: (c: Context<AppEnv>) => boolean): MiddlewareHandler<AppEnv> => async (c, next) => {
  if (!isCached(c)) return optionalAuth(c, next)
  c.set('user', null)
  c.set('session', null)
  await next()
}

/** Database answers are never kept by browsers unless a route says otherwise (cached public data) */
const noStoreByDefault: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store')
}

/** The address of the collection a request belongs to: /api/posts for /api/posts and /api/posts/123 */
const collectionUrl = (c: Context<AppEnv>, withId: boolean) => {
  const url = new URL(c.req.url)
  return url.origin + (withId ? url.pathname.replace(/\/[^/]*$/, '') : url.pathname)
}

/** zod validation with the API's error shape: { code: 'VALIDATION_ERROR', message } */
const body = <S extends z.ZodType>(schema: S) =>
  zValidator('json', schema, (result) => {
    if (!result.success) {
      const issue = result.error.issues[0]
      throw validationError(issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : 'Invalid body')
    }
  })

/** CRUD context for one request, plus the dev cost log when CRUD_STATS=on */
function context(c: Context<AppEnv>): { ctx: CrudCtx; done: () => void } {
  const { db, done } = crudDb(c.env, () => `${c.req.method} ${c.req.path}`)
  const waitUntil = (p: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(p.catch((e) => console.error(e)))
    } catch {
      void p.catch((e) => console.error(e)) // no execution context (e.g. app.request in tests)
    }
  }
  return { ctx: { db, env: c.env, user: crudUser(c), waitUntil }, done }
}

/**
 * The user the access rules see. role is 'admin' ONLY for an active admin (isActiveAdmin, packages/shared: fresh role,
 * not banned, passkey sign-in < 12 h ago); any other admin session is treated exactly like a user.
 */
function crudUser(c: Context<AppEnv>): CrudCtx['user'] {
  const user = c.get('user')
  if (!user) return null
  return { id: user.id, role: isActiveAdmin(user, c.get('session')) ? 'admin' : 'user' }
}

async function run<T>(c: Context<AppEnv>, fn: (ctx: CrudCtx) => Promise<T>): Promise<T> {
  const { ctx, done } = context(c)
  try {
    return await fn(ctx)
  } finally {
    done()
  }
}

/**
 * The routes of one resource, ONLY those in its `operations` (the others don't exist: 404):
 *   list    GET /         cursor pages, filters, sort, include
 *   get     GET /:id      one row
 *   create  POST /        → 201
 *   update  PATCH /:id
 *   remove  DELETE /:id   → 204
 * The type keeps exactly those routes, so apps/web's typed client knows each route, input and output.
 */
export function crudRoutes<R extends AnyResource>(res: R) {
  const mw = (op: Operation) => {
    const list = [...(res.middleware?.all ?? []), ...(res.middleware?.[op] ?? [])]
    return list.length ? (every(...list) as MiddlewareHandler<AppEnv>) : passthrough
  }
  type Out = OutOf<R>

  const listSession = sessionUnless((c) => listCacheKey(res, new URL(c.req.url)) !== null)
  const itemSession = sessionUnless((c) => itemCacheKey(res, new URL(c.req.url)) !== null)

  /** After a successful change: purge ONLY that row and the first list pages (cached tables only) */
  const purgeAfterWrite = async (c: Context<AppEnv>, id: string | null) => {
    if (!res.cache) return
    const keys = affectedKeys(res, collectionUrl(c, id !== null), id)
    const { ctx } = context(c)
    await purge(keys, getConfig(c.env).purge, ctx.waitUntil)
  }

  // One small app per operation (typed); only the listed ones are mounted below
  const routes = {
    list: new Hono<AppEnv>().get('/', listSession, mw('list'), async (c) => {
      const key = listCacheKey(res, new URL(c.req.url))
      if (key) {
        const hit = await readCache(key)
        if (hit) return hit as unknown as ReturnType<typeof c.json<Page<Out>, 200>>
        return (await writeCache(res, key, await run(c, (ctx) => repo.list(res, ctx, c.req.query())))) as unknown as ReturnType<typeof c.json<Page<Out>, 200>>
      }
      return c.json((await run(c, (ctx) => repo.list(res, ctx, c.req.query()))) as Page<Out>)
    }),
    get: new Hono<AppEnv>().get('/:id', itemSession, mw('get'), async (c) => {
      const key = itemCacheKey(res, new URL(c.req.url))
      if (key) {
        const hit = await readCache(key)
        if (hit) return hit as unknown as ReturnType<typeof c.json<Out, 200>>
        return (await writeCache(res, key, await run(c, (ctx) => repo.get(res, ctx, c.req.param('id'))))) as unknown as ReturnType<typeof c.json<Out, 200>>
      }
      return c.json((await run(c, (ctx) => repo.get(res, ctx, c.req.param('id'), c.req.query('include')))) as Out)
    }),
    create: new Hono<AppEnv>().post('/', optionalAuth, mw('create'), body(res.create as CreateOf<R>), async (c) => {
      const out = await run(c, (ctx) => repo.create(res, ctx, c.req.valid('json') as Record<string, unknown>))
      await purgeAfterWrite(c, null)
      return c.json(out as Out, 201)
    }),
    update: new Hono<AppEnv>().patch('/:id', optionalAuth, mw('update'), body(res.update as UpdateOf<R>), async (c) => {
      const out = await run(c, (ctx) => repo.update(res, ctx, c.req.param('id'), c.req.valid('json') as Record<string, unknown>))
      await purgeAfterWrite(c, c.req.param('id'))
      return c.json(out as Out)
    }),
    remove: new Hono<AppEnv>().delete('/:id', optionalAuth, mw('remove'), async (c) => {
      await run(c, (ctx) => repo.remove(res, ctx, c.req.param('id')))
      await purgeAfterWrite(c, c.req.param('id'))
      return c.body(null, 204)
    }),
  }

  const app = new Hono<AppEnv>()
    .use(
      bodyLimit({
        maxSize: 100 * 1024,
        onError: (c) => c.json(errorBody('PAYLOAD_TOO_LARGE', 'The request is too large.'), 413),
      }),
    )
    .use(noStoreByDefault)
  for (const op of res.operations as readonly Operation[]) app.route('/', routes[op])

  type Routes = typeof routes
  return app as unknown as Hono<AppEnv, AsSchema<UnionToIntersection<SchemaOf<Routes[OpsOf<R> & keyof Routes]>>>, '/'>
}
