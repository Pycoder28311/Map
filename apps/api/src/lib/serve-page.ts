import { publicConfigTag } from '@backendformat/shared'
import type { Bindings } from '../bindings'
import { getConfig } from './config'
import { EnvError } from './env'
import { publicConfig } from './public-config'

/** Request headers that would let the asset server answer 304 with the page as it was WITHOUT the config */
const CONDITIONAL = ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range']

/**
 * Every request outside /api: the file from the React build (wrangler.jsonc → assets). JS, CSS and
 * images never get here (run_worker_first excludes /assets/* and /favicon.svg). For the HTML page,
 * the config tag is added at the end of <head>; the page keeps its headers from _headers (CSP…).
 */
export async function servePage(request: Request, env: Bindings): Promise<Response> {
  const headers = new Headers(request.headers)
  for (const h of CONDITIONAL) headers.delete(h)
  const res = await env.ASSETS.fetch(new Request(request, { headers }))
  if (!res.headers.get('content-type')?.startsWith('text/html')) return res

  let tag: string
  try {
    tag = publicConfigTag(publicConfig(getConfig(env)))
  } catch (err) {
    // a misconfigured deploy: the page still loads (every /api request answers SERVER_MISCONFIGURED)
    console.error(err instanceof EnvError ? err.message : err) // variable names only, never values
    return res
  }
  const page = new HTMLRewriter().on('head', { element: (head) => void head.append(tag, { html: true }) }).transform(res)
  const out = new Response(page.body, page)
  // the page now depends on the settings, not only on the file: never cached as the file was
  out.headers.delete('etag')
  out.headers.delete('last-modified')
  out.headers.set('cache-control', 'no-cache')
  // uploads on their own domain (FILES_PUBLIC_URL): the pages may show those images
  const files = getConfig(env).filesUrl
  const csp = out.headers.get('content-security-policy')
  if (csp && files?.startsWith('https://')) {
    out.headers.set('content-security-policy', csp.replace(/img-src ([^;]*)/, `img-src $1 ${new URL(files).origin}`))
  }
  return out
}
