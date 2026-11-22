import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Unit tests of the React code (hooks and components) in a simulated browser (jsdom).
// fetch is replaced by a fake server in each test: no network, no real API.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['./test/setup.ts'],
  },
})
