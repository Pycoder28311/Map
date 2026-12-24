// Keeps every icon in one place: icons.ts, where each one is named for what it is used for. A new icon is added there
// (or an existing name reused) and imported from it.
import { describe, expect, it } from 'vitest'

// Every source file of the app (src/), as text
const raw = import.meta.glob(['../../../**/*.{ts,tsx}', '!../../../**/*.test.{ts,tsx}', '!./icons.ts'], { query: '?raw', import: 'default', eager: true })

describe('icons', () => {
  it('are imported from icons.ts, never straight from react-icons', () => {
    const wrong = Object.entries(raw)
      .filter(([, text]) => /(from|import\()\s*['"]react-icons/.test(text as string))
      .map(([path]) => path)
    expect(wrong).toEqual([])
  })
})
