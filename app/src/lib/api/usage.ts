import type { Usage } from '@map/shared'
import { request } from './client'

/** GET /api/usage (docs/plans/42): my plan and what I use of it */
export const getUsage = (signal?: AbortSignal) => request<Usage>('/api/usage', { signal })
