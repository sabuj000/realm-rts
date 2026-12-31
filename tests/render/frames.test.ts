/** Tests for sprite frame names and the committed sprite sheets. */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { requiredFrames, teamFrame, unitFrame, type SheetName } from '../../src/render/frames.ts'

type AtlasFrame = { frame: { w: number; h: number }; anchor: { x: number; y: number }; teamPixels?: number }

/** Reads a committed multiatlas and returns its frames by name. */
function atlasFrames(sheet: SheetName): Map<string, AtlasFrame> {
  const path = `assets/sprites/${sheet}.json`
  const atlas = JSON.parse(readFileSync(path, 'utf8')) as { textures: { frames: (AtlasFrame & { filename: string })[] }[] }
  return new Map(atlas.textures.flatMap((t) => t.frames.map((f) => [f.filename, f] as const)))
}

describe('frame names', () => {
  it('names unit frames', () => {
    expect(unitFrame('worker', 'walk', 3, 2)).toBe('worker/walk/3/2')
    expect(teamFrame('worker/walk/3/2')).toBe('worker/walk/3/2#team')
  })

  it('lists 3 oak, 3 pine, a stump, 3 bush, 6 deposit, 4 grass, forest floor and 16 water nature frames', () => {
    expect(requiredFrames('nature')).toHaveLength(3 + 3 + 1 + 3 + 6 + 4 + 1 + 16)
  })
})

describe('sprite sheets', () => {
  it('the nature sheet has every required frame, anchored inside the frame', () => {
    const frames = atlasFrames('nature')
    for (const name of requiredFrames('nature')) {
      const f = frames.get(name)
      expect(f, name).toBeDefined()
      expect(f!.anchor.x).toBeGreaterThanOrEqual(0)
      expect(f!.anchor.x).toBeLessThanOrEqual(1)
      expect(f!.anchor.y).toBeGreaterThanOrEqual(0)
      expect(f!.anchor.y).toBeLessThanOrEqual(1)
    }
  })

  it('the sprite sheets together stay within 4 MB', () => {
    const dir = 'assets/sprites'
    const total = existsSync(dir) ? readdirSync(dir).reduce((sum, f) => sum + statSync(`${dir}/${f}`).size, 0) : 0
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThanOrEqual(4 * 1024 * 1024)
  })
})
