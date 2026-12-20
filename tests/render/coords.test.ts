// Tests for converting between screen, world-pixel, tile and minimap coordinates.
import { describe, it, expect } from 'vitest'
import { minimapToWorldPx, worldPxToTile } from '../../src/render/coords.ts'

const minimap = { x: 800, y: 400, size: 200 }
const map = { width: 64, height: 64 }

describe('coords', () => {
  it('worldPxToTile maps (48, 80) to (1.5, 2.5)', () => {
    expect(worldPxToTile({ x: 48, y: 80 })).toEqual({ x: 1.5, y: 2.5 })
  })
  it("minimapToWorldPx maps the minimap's centre to the map's centre", () => {
    expect(minimapToWorldPx({ x: 900, y: 500 }, minimap, map)).toEqual({ x: 1024, y: 1024 })
  })
  it('minimapToWorldPx clamps clicks outside the minimap to the map edge', () => {
    expect(minimapToWorldPx({ x: 700, y: 1000 }, minimap, map)).toEqual({ x: 0, y: 2048 })
  })
  it('minimapToWorldPx keeps a wide map in proportion', () => {
    // A 128×64 map fills the minimap's width; its height uses the top half.
    expect(minimapToWorldPx({ x: 1000, y: 450 }, minimap, { width: 128, height: 64 })).toEqual({ x: 4096, y: 1024 })
  })
})
