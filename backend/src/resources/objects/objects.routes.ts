import { objectsBatchQuery } from '@map/shared'
import { Hono } from 'hono'
import { toCtx } from '../../lib/crud'
import { validate } from '../../lib/validate'
import { requireAuth, type AuthedEnv } from '../../middleware/auth'
import { objectsBatch } from './objects.repo'

/** GET /api/objects/batch?keys=article:5,map:7 (docs/plans/42): the cards of these objects, the readable ones, in the keys' order */
const objectsRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  .get('/batch', validate('query', objectsBatchQuery), async (c) => c.json(await objectsBatch(toCtx(c), c.req.valid('query').keys)))

export default objectsRoutes
