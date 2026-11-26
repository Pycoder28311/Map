import { readFileSync } from 'node:fs'
import { publicConfigTag } from '@backendformat/shared'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { publicConfigFromVars } from '@backendformat/api/public-config'

const API_DIR = new URL('../api/', import.meta.url)

/** KEY=value lines of apps/api/.dev.vars (comments and blank lines skipped). Missing file → none */
function devVars(): Record<string, string> {
  let text = ''
  try {
    text = readFileSync(new URL('.dev.vars', API_DIR), 'utf8')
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
 * Development only (the Worker does it in production: apps/api/src/lib/public-config.ts). Adds the
 * same config tag to index.html, from the same variables wrangler dev uses (wrangler.jsonc's APP_NAME
 * + .dev.vars), through the same function. Read on every page load, so an edit shows on reload.
 */
function publicConfigInPage(): Plugin {
  return {
    name: 'public-config-in-page',
    apply: 'serve',
    transformIndexHtml(html) {
      const wrangler = readFileSync(new URL('wrangler.jsonc', API_DIR), 'utf8')
      const APP_NAME = wrangler.match(/"APP_NAME"\s*:\s*"([^"]*)"/)?.[1]
      // the switches in wrangler.jsonc "vars" (true / false), and whether the uploads bucket is bound
      const flag = (name: string) => wrangler.match(new RegExp(`"${name}"\\s*:\\s*(true|false)`))?.[1]
      const files = /"binding"\s*:\s*"FILES"/.test(wrangler)
      try {
        const fromWrangler = { APP_NAME, SECURITY_LOG: flag('SECURITY_LOG'), EMAIL_VERIFICATION: flag('EMAIL_VERIFICATION') }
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), publicConfigInPage()],
  server: {
    // `npm run dev:api` (wrangler dev) listens on 8787. The browser only talks to Vite,
    // so the site and /api share one origin and Better Auth cookies work like in production
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
