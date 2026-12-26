import { describe, expect, it } from 'vitest'
import { moved, ordered } from './useSectionOrder'

describe('section order', () => {
  it('keeps the saved order, drops what is gone and puts what is new last', () => {
    expect(ordered(['a', 'b', 'c'], ['c', 'gone', 'a'])).toEqual(['c', 'a', 'b'])
    expect(ordered(['a', 'b'])).toEqual(['a', 'b'])
  })
  it("takes the target's place, down and up", () => {
    expect(moved(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a'])
    expect(moved(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
  })
})
