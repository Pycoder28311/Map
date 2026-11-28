import { Hono } from 'hono'
import { toCtx } from '../../lib/crud'
import { requireAuth, type AuthedEnv } from '../../middleware/auth'
import { usageOf } from './usage.repo'

/** GET /api/usage (docs/plans/42): my plan (Free) and what I use of it */
const usageRoutes = new Hono<AuthedEnv>().use(requireAuth).get('/', async (c) => c.json(await usageOf(toCtx(c))))

export default usageRoutes
