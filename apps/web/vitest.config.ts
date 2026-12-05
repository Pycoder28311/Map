import { createRequire } from 'node:module'
import { defineConfig } from 'vitest/config'

// Map's unit tests (src/**/*.test.ts), in Node. Their own config, so vite.config.ts (its dev plugin runs the API's code) isn't loaded
// for them. The React tests in a simulated browser: vitest.dom.config.ts
export default defineConfig({
  // In Node brotli-wasm has its own (synchronous) build; the browser one fetches its wasm
  test: { alias: { 'brotli-wasm': createRequire(import.meta.url).resolve('brotli-wasm') } },
})
