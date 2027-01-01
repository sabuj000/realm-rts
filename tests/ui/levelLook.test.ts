// Tests for each level's look in the menu: its banner colour and the painted strip of its map.
import { describe, it, expect } from 'vitest'
import { levelByNumber, LEVELS } from '../../src/levels/index.ts'
import { createLevelWorld, levelTerrain } from '../../src/sim/level.ts'
import { Tile } from '../../src/sim/terrain.ts'
import { LEVEL_BANNERS, STRIP_COLORS, mapStripPixels } from '../../src/ui/levelLook.ts'

describe('level look', () => {
  it('levelTerrain is the ground createLevelWorld builds on, and leaves the world unchanged', () => {
    for (const level of [levelByNumber(1)!, levelByNumber(3)!, levelByNumber(10)!]) {
      const world = createLevelWorld(level, 'medium')
      const t = levelTerrain(level)
      expect(t.width).toBe(world.terrain.width)
      for (let i = 0; i < t.tiles.length; i++) if (world.terrain.tiles[i] !== Tile.Building) expect(world.terrain.tiles[i]).toBe(t.tiles[i])
    }
  })

  it('ten distinct banner colours, one per level', () => {
    expect(LEVEL_BANNERS).toHaveLength(LEVELS.length)
    expect(new Set(LEVEL_BANNERS).size).toBe(10)
    for (const c of LEVEL_BANNERS) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('the map strip is the requested size, the same every time, and painted in the map colours', () => {
    const level = levelByNumber(1)!
    const a = mapStripPixels(level, 160, 48)
    expect(a.length).toBe(160 * 48 * 4)
    expect(mapStripPixels(level, 160, 48)).toEqual(a)
    const colours = new Set<string>()
    for (let i = 0; i < a.length; i += 4) {
      colours.add(`${a[i]},${a[i + 1]},${a[i + 2]}`)
      expect(a[i + 3]).toBe(255)
    }
    expect(colours.has(STRIP_COLORS[Tile.Grass].join(','))).toBe(true)
    expect(colours.has(STRIP_COLORS[Tile.Forest].join(','))).toBe(true)
  })
})
