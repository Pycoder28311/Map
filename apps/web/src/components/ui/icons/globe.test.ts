import { describe, expect, it } from 'vitest'
import { ROWS, spunGlobe } from './globe'

describe('spunGlobe', () => {
  it('is the drawing itself at the start and the end, and as good as it just beside them', () => {
    expect(spunGlobe(0)).toEqual(ROWS)
    expect(spunGlobe(1)).toEqual(ROWS)
    expect(spunGlobe(1e-9)).toEqual(ROWS)
  })

  it('keeps the outline and the stand where they are', () => {
    const still = (rows: string[]) => rows.map((row) => row.replace(/[^.oMNm]/g, ' '))
    for (const turn of [0.1, 0.25, 0.5, 0.8]) expect(still(spunGlobe(turn))).toEqual(still(ROWS))
  })

  it('moves the land from the left to the right', () => {
    // row 10's land begins further right a little later
    const start = (turn: number) => spunGlobe(turn)[10].search(/[GPRTYgkprty]/)
    expect(start(0.05)).toBeGreaterThan(start(0))
  })
})
