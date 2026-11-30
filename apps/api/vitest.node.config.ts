// Map's API tests run in Node (vitest run src), not in the Workers runtime. Worker-only modules get a stand-in here.
// BackendFormat's own tests (test/, Workers runtime) come back with docs/plans/49.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { 'cloudflare:workers': fileURLToPath(new URL('./src/testing/cloudflare-workers.ts', import.meta.url)) },
  },
})
