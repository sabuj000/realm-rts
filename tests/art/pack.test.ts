/** Tests for the sprite-sheet packer used by `npm run art`. */
import { describe, expect, it } from 'vitest'
import { packFrames } from '../../art/pack.ts'

describe('packFrames', () => {
  it('places every frame once, inside its page, without overlaps', () => {
    const sizes = Array.from({ length: 300 }, (_, i) => ({ name: `f${i}`, w: 40 + (i % 7) * 8, h: 40 + (i % 5) * 10 }))
    const size = new Map(sizes.map((s) => [s.name, s]))
    const { pages } = packFrames(sizes, 512)
    const names = pages.flatMap((p) => p.frames.map((f) => f.name))
    expect(names.sort()).toEqual(sizes.map((s) => s.name).sort())
    for (const p of pages) {
      expect(Math.max(p.w, p.h)).toBeLessThanOrEqual(512)
      const boxes = p.frames.map((f) => ({ ...f, w: size.get(f.name)!.w, h: size.get(f.name)!.h }))
      for (const b of boxes) {
        expect(b.x + b.w).toBeLessThanOrEqual(p.w)
        expect(b.y + b.h).toBeLessThanOrEqual(p.h)
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!
          const b = boxes[j]!
          const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
          expect(apart, `${a.name} overlaps ${b.name}`).toBe(true)
        }
      }
    }
  })

  it('opens a new page when a page is full', () => {
    expect(packFrames(Array.from({ length: 20 }, (_, i) => ({ name: `f${i}`, w: 100, h: 100 })), 256).pages.length).toBe(5)
  })

  it('rejects a frame larger than a page', () => {
    expect(() => packFrames([{ name: 'big', w: 600, h: 10 }], 512)).toThrow(/big/)
  })
})
