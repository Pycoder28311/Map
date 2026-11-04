import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // `npm run dev:api` (wrangler dev) listens on 8787. The browser only talks to Vite,
    // so the site and /api share one origin and Better Auth cookies work like in production
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
