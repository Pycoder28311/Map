import type { AppType } from '@backendformat/api'
import { hc } from 'hono/client'

// Typed client for the Hono API: routes, inputs and JSON responses come from apps/api's AppType.
// e.g. await parseResponse(api.api.notes.$post({ json: { title: 'Hi' } }))
// (parseResponse from 'hono/client' returns the success body and throws on a 4xx/5xx)
export const api = hc<AppType>(window.location.origin, {
  init: { credentials: 'include' },
})
