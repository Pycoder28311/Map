import { commentFilter, commentInput, commentUpdate, myCommentsFilter, pageQuery } from '@map/shared'
import { Hono } from 'hono'
import { crudRoutes, toCtx } from '../../lib/crud'
import { toPageParams } from '../../lib/pagination'
import { validate } from '../../lib/validate'
import { requireAuth, type AppEnv } from '../../middleware/auth'
import { commentsRepo, listMyComments } from './comments.repo'

/**
 * /api/comments (docs/plans/37): GET /?articleId=&parentId=&cursor= (one level, a page at a time), POST (10 a minute per person),
 * PATCH /:id, DELETE /:id, signed in; the repo checks the article's access. And GET /mine?q=&cursor= (docs/plans/42): the comments I
 * wrote, each with its article. /mine comes first: /:id takes numbers only
 */
const commentsRoutes = new Hono<AppEnv>()
  .get('/mine', requireAuth, validate('query', pageQuery.extend(myCommentsFilter.shape)), async (c) => {
    const query = c.req.valid('query')
    return c.json(await listMyComments(toCtx(c), toPageParams(query), query.q))
  })
  .route(
    '/',
    crudRoutes({
      access: 'owner',
      create: commentInput,
      update: commentUpdate,
      filter: commentFilter,
      repo: commentsRepo,
    }),
  )

export default commentsRoutes
