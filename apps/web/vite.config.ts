import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { publicConfigTag } from '@backendformat/shared'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { publicConfigFromVars } from '../api/src/lib/public-config.ts'
import { SITE_URL } from './src/config.ts'

/** apps/api, as a path (the Worker's own types, which vite.config.ts also sees, have their own URL) */
const apiFile = (name: string) => fileURLToPath(new URL(`../api/${name}`, import.meta.url).href)

/** KEY=value lines of apps/api/.dev.vars (comments and blank lines skipped). Missing file → none */
function devVars(): Record<string, string> {
  let text = ''
  try {
    text = readFileSync(apiFile('.dev.vars'), 'utf8')
  } catch {
    return {}
  }
  const vars: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) vars[m[1]!] = m[2]!.replace(/^(["'])(.*)\1$/, '$2')
  }
  return vars
}

/**
 * Development only (BackendFormat's; the Worker does it in production: apps/api/src/lib/serve-page.ts). Adds the public config tag
 * to index.html (which sign-in options are on: email, codes, Google, Turnstile…), from the variables wrangler dev uses (wrangler.jsonc
 * + .dev.vars), through the same function. Read on every page load, so an edit shows on reload.
 */
function publicConfigInPage(): Plugin {
  return {
    name: 'public-config-in-page',
    apply: 'serve',
    transformIndexHtml(html) {
      const wrangler = readFileSync(apiFile('wrangler.jsonc'), 'utf8')
      const APP_NAME = wrangler.match(/"APP_NAME"\s*:\s*"([^"]*)"/)?.[1]
      // the switches in wrangler.jsonc "vars" (true / false), and whether the uploads bucket is bound
      const flag = (name: string) => wrangler.match(new RegExp(`"${name}"\\s*:\\s*(true|false)`))?.[1]
      const files = /"binding"\s*:\s*"FILES"/.test(wrangler)
      try {
        const fromWrangler = { APP_NAME, SECURITY_LOG: flag('SECURITY_LOG'), EMAIL_VERIFICATION: flag('EMAIL_VERIFICATION'), EMAIL_CODES: flag('EMAIL_CODES') }
        const tag = publicConfigTag(publicConfigFromVars({ ...fromWrangler, ...devVars() }, { files }))
        return html.replace('</head>', `  ${tag}\n  </head>`)
      } catch (err) {
        // the same error wrangler dev gives: fix apps/api/.dev.vars (see .dev.vars.example)
        console.error(`apps/api/.dev.vars: ${err instanceof Error ? err.message : String(err)}`)
        return html
      }
    },
  }
}

const apiTarget = process.env.API_PROXY === 'live' ? SITE_URL : (process.env.API_PROXY ?? 'http://127.0.0.1:8787')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), publicConfigInPage()],
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  server: {
    // IPv4 loopback: on this machine "localhost" resolves to IPv6 only, and Firefox opens the
    // dev WebSocket over IPv4. Tauri's devUrl uses the same address.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true, // fail instead of moving to another port (Tauri expects 5173)
    // Dev only: the website calls its own origin (/api/...), forwarded to the local API (`npm run dev:api`: database v2,
    // docs/plans/51), or to API_PROXY (e.g. the live site's address: API_PROXY=live). In production the Worker serves the website
    // itself, so /api is the same origin there too.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
  },
})
