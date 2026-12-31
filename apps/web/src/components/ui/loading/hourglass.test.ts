import { describe, expect, it } from 'vitest'
import { dustAt, GRAINS, hourglass } from './hourglass'

describe('the loading hourglass', () => {
  it('has all its dust in the top half at 0% and in the bottom half at 100%', () => {
    expect(dustAt(0).top.size).toBe(GRAINS)
    expect(dustAt(0).bottom.size).toBe(0)
    expect(dustAt(100).top.size).toBe(0)
    expect(dustAt(100).bottom.size).toBe(GRAINS)
  })

  it('never loses a grain on the way, and none goes back up', () => {
    let before = dustAt(0).bottom
    for (let percent = 1; percent <= 100; percent++) {
      const { top, bottom } = dustAt(percent)
      expect(top.size + bottom.size).toBe(GRAINS)
      for (const grain of before) expect(bottom.has(grain)).toBe(true)
      before = bottom
    }
  })

  it('moves while it pours and is still once all fell', () => {
    expect(hourglass(50, 1)).not.toEqual(hourglass(50, 2))
    expect(hourglass(100, 1)).toEqual(hourglass(100, 2))
  })
})
