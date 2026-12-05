import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// (BackendFormat's setup.ts also empties its query cache: Map has none yet, docs/plans/51)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
