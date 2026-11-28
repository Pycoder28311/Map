import type { MyComment, Page, ProfileObject } from '@map/shared'
import { request } from './client'
import { toQuery, type PageOptions } from './resource'

/** The comments I wrote, newest first, each with its article (the profile's Comments tab, docs/plans/42) */
export const myComments = (q: string | undefined, page: PageOptions = {}, signal?: AbortSignal) =>
  request<Page<MyComment>>(`/api/comments/mine${toQuery({ q, limit: page.limit, cursor: page.cursor })}`, { signal })

/** The cards of these objects (panel keys, `article:5`), the ones I may still read, in their order (the Saved tab) */
export const objectsBatch = (keys: string[], signal?: AbortSignal) =>
  keys.length === 0 ? Promise.resolve([]) : request<ProfileObject[]>(`/api/objects/batch${toQuery({ keys: keys.join(',') })}`, { signal })
