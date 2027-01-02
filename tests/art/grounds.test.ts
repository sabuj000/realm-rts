// The ground pictures `npm run grounds` bakes: one per level, WebP, 32 px per tile, within budget.
import { describe, it, expect } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import { LEVELS } from '../../src/levels/index.ts'

const path = (n: number) => `assets/grounds/level-${String(n).padStart(2, '0')}.webp`

/** Width and height from a WebP file's first chunk (VP8, VP8L or VP8X). */
function webpSize(bytes: Buffer): { width: number; height: number } {
  const chunk = bytes.subarray(12, 16).toString('ascii')
  if (chunk === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 }
  throw new Error(`unknown WebP chunk ${chunk}`)
}

describe('baked grounds', () => {
  it('every level 1–10 has a WebP ground, at most 450 KB, 4 MB in all', () => {
    expect(LEVELS.length).toBe(10)
    let total = 0
    for (const level of LEVELS) {
      const bytes = readFileSync(path(level.number))
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
      const size = statSync(path(level.number)).size
      expect(size).toBeLessThanOrEqual(450 * 1024)
      total += size
    }
    expect(total).toBeLessThanOrEqual(4 * 1024 * 1024)
  })

  it('each ground is 32 px per tile: the WebP header width/height equal size × 32', () => {
    for (const level of LEVELS) {
      const { width, height } = webpSize(readFileSync(path(level.number)))
      expect({ width, height }).toEqual({ width: level.size[0] * 32, height: level.size[1] * 32 })
    }
  })
})
