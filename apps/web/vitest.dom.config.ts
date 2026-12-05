import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// BackendFormat's React tests in a simulated browser (jsdom), the ones Map has adopted so far (docs/plans/52); fetch is never real.
// The rest of apps/web/test is BackendFormat's CRUD screens and client (TanStack), which Map doesn't use (docs/plans/51, 53)
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['test/app-context.test.tsx', 'test/admin-status.test.tsx', 'test/error-page.test.tsx', 'test/safe-link.test.tsx', 'test/auth-*.test.tsx', 'test/map-*.test.tsx'],
    setupFiles: ['./test/dom-setup.ts'],
    // Map imports react-router-dom, BackendFormat's tests react-router: one copy of the router for both (else each has its own
    // context). In v7 react-router-dom only re-exports react-router
    alias: { 'react-router-dom': 'react-router' },
  },
})
