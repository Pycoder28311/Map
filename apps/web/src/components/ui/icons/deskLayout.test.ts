import { describe, expect, it } from 'vitest'
import { deskLayout, pathOf, TONES } from './deskLayout'
import { DESKS } from './deskSprites'

const SPRITES = DESKS.dashboard

const all = (desk: ReturnType<typeof deskLayout>) => desk.flatMap((o) => [...o.ink, ...o.soft])

describe('deskLayout', () => {
  it('is the same every time for the same size', () => {
    expect(deskLayout(SPRITES, 120, 18)).toEqual(deskLayout(SPRITES, 120, 18))
  })

  it('keeps everything inside the strip, and no pixel used twice', () => {
    const pixels = all(deskLayout(SPRITES, 150, 18))
    for (const { x, y } of pixels) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(150)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThan(18)
    }
    expect(new Set(pixels.map(({ x, y }) => `${x},${y}`)).size).toBe(pixels.length)
    expect(pixels.length).toBeGreaterThan(0)
  })

  it('shows each of the three objects once, however wide the strip', () => {
    const narrow = deskLayout(SPRITES, 80, 30)
    const wide = deskLayout(SPRITES, 200, 30)
    expect(SPRITES).toHaveLength(3)
    const count = (desk: ReturnType<typeof deskLayout>) => desk.reduce((sum, o) => sum + o.ink.length + o.soft.length, 0)
    const sprite = SPRITES.map((s) => s.join('').replace(/\./g, '').length).reduce((a, b) => a + b)
    expect(count(wide)).toBe(sprite)
    expect(count(narrow)).toBe(sprite)
    expect(wide).toHaveLength(3)
  })

  it('turns each object a little, the same every time', () => {
    const objects = deskLayout(SPRITES, 150, 30)
    for (const { angle } of objects) {
      expect(Math.abs(angle)).toBeGreaterThanOrEqual(4)
      expect(Math.abs(angle)).toBeLessThanOrEqual(9)
    }
    expect(deskLayout(SPRITES, 150, 30).map((o) => o.angle)).toEqual(objects.map((o) => o.angle))
  })

  it.each(Object.entries(DESKS))('has three rectangular sprites of known pixels only for %s, which fit in the navbar', (_, sprites) => {
    expect(sprites).toHaveLength(3)
    for (const sprite of sprites) {
      expect(new Set(sprite.map((line) => line.length)).size).toBe(1)
      expect(sprite.join('')).toMatch(new RegExp(`^[.${Object.keys(TONES).join('')}]+$`))
      expect(sprite.length).toBeLessThanOrEqual(30)
    }
  })

  it('makes one rectangle of each run of pixels', () => {
    expect(pathOf([{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 5, y: 0 }, { x: 0, y: 2 }])).toBe('M1 0h3v1h-3zM5 0h1v1h-1zM0 2h1v1h-1z')
  })
})
