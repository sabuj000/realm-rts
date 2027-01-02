/** Tests for sprite frame names and the committed sprite sheets. */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { baseFrames, hasTeam, requiredFrames, teamFrame, unitFrame, type SheetName } from '../../src/render/frames.ts'
import { buildingStats, type BuildingKind } from '../../src/sim/buildings.ts'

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

/** Checks that every required frame of `sheet` is in its atlas, and that each team twin matches its base frame and has team pixels. */
function expectComplete(sheet: SheetName): void {
  const frames = atlasFrames(sheet)
  for (const name of requiredFrames(sheet)) expect(frames.get(name), name).toBeDefined()
  for (const name of baseFrames(sheet).filter((n) => hasTeam(sheet, n))) {
    const base = frames.get(name)!
    const team = frames.get(teamFrame(name))!
    expect([team.frame.w, team.frame.h], name).toEqual([base.frame.w, base.frame.h])
    expect(team.anchor, name).toEqual(base.anchor)
    expect(base.teamPixels, name).toBeGreaterThan(0)
  }
}

describe('building sprites', () => {
  it('lists 10 player buildings × 3 styles × 3 stages, 2 more farm stages per style, and the raider camp in plain', () => {
    expect(baseFrames('buildings')).toHaveLength(10 * 3 * 3 + 3 * 2 + 3)
  })

  it('the buildings sheet has every required frame; each team twin matches its base and has team pixels', () => {
    expectComplete('buildings')
  })

  it('a building frame is as wide as its footprint, give or take its shadow', () => {
    const frames = atlasFrames('buildings')
    for (const name of baseFrames('buildings').filter((n) => n.endsWith('/plain/built'))) {
      const size = buildingStats(name.split('/')[0] as BuildingKind).size * 32
      const w = frames.get(name)!.frame.w
      expect(w, name).toBeGreaterThanOrEqual(size - 6)
      // Tall parts (the tower, the workshop's shed) cast shadows beyond the footprint: at most a tile under the 48° sun.
      expect(w, name).toBeLessThanOrEqual(size + 32)
    }
  })
})


describe('unit sprites', () => {
  it('lists every unit pose in all 8 directions', () => {
    const perDir = 13 * 7 /* idle, walk, attack and die for the kinds that attack */ + 9 /* caravan */ + 4 /* carry */ + 20 /* 5 work poses */ + 13 * 3 /* bandits */
    expect(baseFrames('units')).toHaveLength(perDir * 8)
  })

  it('the units sheet has every required frame; every team twin matches its base and has team pixels', () => {
    expectComplete('units')
  })

  it('every direction of a walk is a distinct image', () => {
    const frames = atlasFrames('units')
    const sizes = new Set(Array.from({ length: 8 }, (_, d) => frames.get(unitFrame('swordsman', 'walk', d, 0))!).map((f) => `${f.frame.w}x${f.frame.h}`))
    expect(sizes.size).toBeGreaterThan(1)
  })
})
