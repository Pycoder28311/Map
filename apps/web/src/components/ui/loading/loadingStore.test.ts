import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLoadingStore, DELAY, FINISH, GRACE, percentAfter } from './loadingStore'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('when the hourglass shows', () => {
  it('never for a load that is over at once', () => {
    const store = createLoadingStore()
    const seen: string[] = []
    store.subscribe(() => seen.push(store.phase()))
    const end = store.begin()
    vi.advanceTimersByTime(DELAY - 1)
    end()
    vi.advanceTimersByTime(5000)
    expect(seen).toEqual(['waiting', 'idle'])
  })

  it('from the delay until all is loaded, then finishes', () => {
    const store = createLoadingStore()
    const [a, b] = [store.begin(), store.begin()]
    vi.advanceTimersByTime(DELAY)
    expect(store.phase()).toBe('shown')
    a()
    a() // (twice counts once)
    vi.advanceTimersByTime(5000)
    expect(store.phase()).toBe('shown')
    b()
    vi.advanceTimersByTime(GRACE)
    expect(store.phase()).toBe('done')
    vi.advanceTimersByTime(FINISH)
    expect(store.phase()).toBe('idle')
  })

  it('requests one after the other are one wait', () => {
    const store = createLoadingStore()
    for (let i = 0; i < 3; i++) {
      const end = store.begin()
      vi.advanceTimersByTime(DELAY / 2)
      end()
      vi.advanceTimersByTime(GRACE / 2)
    }
    store.begin()
    vi.advanceTimersByTime(0)
    expect(store.phase()).toBe('shown')
    vi.advanceTimersByTime(5000)
    expect(store.phase()).toBe('shown')
  })

  it('a load that begins while it finishes is a new wait', () => {
    const store = createLoadingStore()
    const end = store.begin()
    vi.advanceTimersByTime(DELAY)
    end()
    vi.advanceTimersByTime(GRACE)
    store.begin()
    expect(store.phase()).toBe('done')
    vi.advanceTimersByTime(FINISH)
    expect(store.phase()).toBe('waiting')
    vi.advanceTimersByTime(DELAY)
    expect(store.phase()).toBe('shown')
  })
})

it('the percentage grows and is 100 only once loaded', () => {
  expect(percentAfter(0)).toBe(0)
  expect(percentAfter(2000)).toBeGreaterThan(percentAfter(1000))
  expect(percentAfter(10 ** 9)).toBeLessThan(100)
})
