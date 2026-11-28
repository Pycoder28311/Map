import { likeInput, likeQuery, myLikesFilter, pageQuery } from '@map/shared'
import { Hono } from 'hono'
import { toCtx } from '../../lib/crud'
import { toPageParams } from '../../lib/pagination'
import { validate } from '../../lib/validate'
import { requireAuth, type AuthedEnv } from '../../middleware/auth'
import { like, likeState, myLikes, unlike } from './likes.repo'

/**
 * /api/likes (docs/plans/42), signed in: POST { objectType, objectId } like (201, or 200 when liked already; 30 a minute with follows),
 * DELETE ?objectType=&objectId= unlike (204), GET ?objectType=&objectId= { liked, count }, GET /mine?q=&limit=&cursor= the objects I liked
 */
const likesRoutes = new Hono<AuthedEnv>()
  .use(requireAuth)
  .get('/mine', validate('query', pageQuery.extend(myLikesFilter.shape)), async (c) => {
    const query = c.req.valid('query')
    return c.json(await myLikes(toCtx(c), toPageParams(query), query.q))
  })
  .get('/', validate('query', likeQuery), async (c) => c.json(await likeState(toCtx(c), c.req.valid('query'))))
  .post('/', validate('json', likeInput), async (c) => {
    const made = await like(toCtx(c), c.req.valid('json'))
    return c.json(made.like, made.created ? 201 : 200)
  })
  .delete('/', validate('query', likeQuery), async (c) => {
    await unlike(toCtx(c), c.req.valid('query'))
    return c.body(null, 204)
  })

export default likesRoutes
