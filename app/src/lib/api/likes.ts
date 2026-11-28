import type { LikableName, Like, LikeState, Page, ProfileObject } from '@map/shared'
import { request } from './client'
import { toQuery, type PageOptions } from './resource'

/** /api/likes (docs/plans/42): like / unlike an object, its Like button's state, and the objects I liked */
export const likeObject = (objectType: LikableName, objectId: number) => request<Like>('/api/likes', { method: 'POST', json: { objectType, objectId } })
export const unlikeObject = (objectType: LikableName, objectId: number) => request<void>(`/api/likes${toQuery({ objectType, objectId })}`, { method: 'DELETE' })
export const likeState = (objectType: LikableName, objectId: number, signal?: AbortSignal) => request<LikeState>(`/api/likes${toQuery({ objectType, objectId })}`, { signal })
export const myLikes = (q: string | undefined, page: PageOptions = {}, signal?: AbortSignal) =>
  request<Page<ProfileObject>>(`/api/likes/mine${toQuery({ q, limit: page.limit, cursor: page.cursor })}`, { signal })
