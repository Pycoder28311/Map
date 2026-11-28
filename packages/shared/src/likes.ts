// Likes (docs/plans/42): a person likes an object they may read (an article, a map, a project or a folder: the explorable tables), their
// own too. Kept on the server, one row per person and object; the profile's Liked tab lists them, newest like first.
import { z } from 'zod'
import { entityId, queryId } from './common'
import { EXPLORABLE, type ExplorableName } from './data.config'
import { searchText } from './explore'

/** What can be liked: the tables Explore lists */
export const LIKABLE = EXPLORABLE
export type LikableName = ExplorableName

/** POST /api/likes: like this object (nothing changes when it is liked already) */
export const likeInput = z.object({ objectType: z.enum(LIKABLE), objectId: entityId })
export type LikeInput = z.infer<typeof likeInput>

/** GET /api/likes?objectType=&objectId= (the Like button) and DELETE /api/likes?objectType=&objectId= (unlike) */
export const likeQuery = z.object({ objectType: z.enum(LIKABLE), objectId: queryId })
export type LikeQuery = z.infer<typeof likeQuery>

/** GET /api/likes/mine?q=: the objects I liked, a page at a time; `q` searches their titles */
export const myLikesFilter = z.object({ q: searchText })

/** An object's likes, as its Like button shows them */
export type LikeState = { liked: boolean; count: number }

/** A like, as POST answers it */
export type Like = { id: number; likedAt: string }
