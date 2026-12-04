// GET /api/users/lookup?email= (docs/plans/34, 50): the person with exactly this email (the privacy panel adds them), as
// { id, name, image }, never their email. 404 when there is none, and the same 404 when it is the caller. One read through the email's
// unique index. Limited per person (USER_LOOKUP, 20 a minute), so nobody can test many emails for an account
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { getDb } from '../db'
import { user } from '../db/schema'
import { notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { limitPerPerson } from './social'

const lookupQuery = z.object({ email: z.email().max(254).transform((email) => email.trim().toLowerCase()) })

export const usersRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  // the limit before the query is read: every try counts, a malformed one too
  .use('/lookup', async (c, next) => {
    await limitPerPerson(c.env.USER_LOOKUP, c.var.user.id, 'Too many searches. Please wait a minute and try again.')
    await next()
  })
  .get('/lookup', validate('query', lookupQuery), async (c) => {
    const { email } = c.req.valid('query')
    const [found] = await getDb(c.env).select({ id: user.id, name: user.name, image: user.image }).from(user).where(eq(user.email, email)).limit(1)
    if (!found || found.id === c.var.user.id) throw notFound('Nobody with this email')
    return c.json(found, 200, { 'Cache-Control': 'private, no-store' })
  })
