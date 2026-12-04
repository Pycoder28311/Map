/// <reference types="vitest/config" />
import { createRequire } from 'node:module'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { SITE_URL } from './src/config.ts'

const apiTarget = process.env.API_PROXY === 'live' ? SITE_URL : (process.env.API_PROXY ?? 'http://127.0.0.1:8787')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Tests run in Node, where brotli-wasm has its own (synchronous) build; the browser one fetches its wasm
  test: { alias: { 'brotli-wasm': createRequire(import.meta.url).resolve('brotli-wasm') } },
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
