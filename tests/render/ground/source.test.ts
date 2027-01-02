// Which ground a match draws: a level's baked picture, or the painter.
import { describe, it, expect } from 'vitest'
import { groundSource } from '../../../src/render/ground/source.ts'

describe('groundSource', () => {
  it('each level 1–10 maps to its hashed level-NN.webp URL', () => {
    for (let n = 1; n <= 10; n++) {
      const source = groundSource({ kind: 'level', levelNumber: n }, false)
      expect(source.kind).toBe('image')
      if (source.kind === 'image') expect(source.url).toMatch(new RegExp(`level-${String(n).padStart(2, '0')}.*\\.webp`))
    }
  })

  it('free play paints', () => {
    expect(groundSource({ kind: 'free' }, false)).toEqual({ kind: 'paint' })
  })

  it('a failed image load paints instead', () => {
    expect(groundSource({ kind: 'level', levelNumber: 3 }, true)).toEqual({ kind: 'paint' })
  })

  it('an unknown level number paints', () => {
    expect(groundSource({ kind: 'level', levelNumber: 99 }, false)).toEqual({ kind: 'paint' })
  })

  it('groundScaleOf fits a ground texture to the map: a baked picture at 32 px is 1, a painting at 16 px is 2', async () => {
    const { groundScaleOf } = await import('../../../src/render/ground/source.ts')
    expect(groundScaleOf(64 * 32, 64)).toBe(1)
    expect(groundScaleOf(64 * 16, 64)).toBe(2)
  })
})
