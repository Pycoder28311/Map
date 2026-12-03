// Map's API tests run in Node (vitest run src), not in the Workers runtime. Worker-only modules get a stand-in here.
// The Workers-runtime tests (test/) run with vitest.config.ts. parked/ (the old routes plan 50 rewrites) is never run.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['src/**/*.test.ts'] },
  resolve: {
    alias: { 'cloudflare:workers': fileURLToPath(new URL('./src/testing/cloudflare-workers.ts', import.meta.url)) },
  },
})
