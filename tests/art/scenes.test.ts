// The backdrop pictures `npm run scenes` renders: one per scene, WebP, and small enough to load quickly.
import { describe, it, expect } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import { SCENE_IDS } from '../../src/game/story.ts'

describe('backdrop scenes', () => {
  it('every scene is rendered, WebP, at most 300 KB, 1.5 MB in all', () => {
    let total = 0
    for (const id of SCENE_IDS) {
      const path = `assets/scenes/${id}.webp`
      const bytes = readFileSync(path)
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF')
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP')
      const size = statSync(path).size
      expect(size).toBeLessThanOrEqual(300 * 1024)
      total += size
    }
    expect(total).toBeLessThanOrEqual(1.5 * 1024 * 1024)
  })
})
