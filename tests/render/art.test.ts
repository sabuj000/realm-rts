// Tests for the shapes the detailed graphics draw: the same every time, inside their tile or footprint, and distinct per building.
import { describe, it, expect } from 'vitest'
import { buildingArt, tileArt, type Shape } from '../../src/render/art.ts'
import { Tile } from '../../src/sim/terrain.ts'
import buildingData from '../../src/data/buildings.json'
import type { BuildingKind } from '../../src/sim/buildings.ts'

const BUILDING_KINDS = Object.keys(buildingData.buildings) as BuildingKind[]

/** Every coordinate a shape covers, as [x, y] pairs; a circle's reach counts. */
const extent = (s: Shape): [number, number][] => {
  if (s.kind === 'rect') return [[s.x, s.y], [s.x + s.w, s.y + s.h]]
  if (s.kind === 'circle') return [[s.x - s.r, s.y - s.r], [s.x + s.r, s.y + s.r]]
  const pts: [number, number][] = []
  for (let i = 0; i < s.points.length; i += 2) pts.push([s.points[i]!, s.points[i + 1]!])
  return pts
}
const inside = (shapes: Shape[], size: number) => shapes.every((s) => extent(s).every(([x, y]) => x >= 0 && y >= 0 && x <= size && y <= size))
const count = (shapes: Shape[], color: number) => shapes.filter((s) => s.color === color).length

describe('art', () => {
  it('tile art is the same every time and stays inside its tile', () => {
    for (const tile of Object.values(Tile)) {
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
          const shapes = tileArt(tile, x, y)
          expect(tileArt(tile, x, y)).toEqual(shapes)
          expect(inside(shapes, 1), `tile ${tile} at ${x},${y}`).toBe(true)
        }
      }
    }
  })

  it('tile art follows the counts', () => {
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) {
        const grass = tileArt(Tile.Grass, x, y).length
        expect(grass).toBeGreaterThanOrEqual(0)
        expect(grass).toBeLessThanOrEqual(2)
        const crowns = count(tileArt(Tile.Forest, x, y), 0x3f7d32)
        expect(crowns).toBeGreaterThanOrEqual(2)
        expect(crowns).toBeLessThanOrEqual(3)
        const trunks = count(tileArt(Tile.Forest, x, y), 0x5b3a1e)
        expect(trunks).toBe(crowns)
        const berries = count(tileArt(Tile.Berries, x, y), 0xd94f8a)
        expect(berries).toBeGreaterThanOrEqual(3)
        expect(berries).toBeLessThanOrEqual(5)
        expect(count(tileArt(Tile.Berries, x, y), 0x3f7d32)).toBe(1)
        const rocks = count(tileArt(Tile.Stone, x, y), 0x6b7280)
        expect(rocks).toBeGreaterThanOrEqual(2)
        expect(rocks).toBeLessThanOrEqual(3)
        const flecks = count(tileArt(Tile.Gold, x, y), 0xfde047)
        expect(flecks).toBeGreaterThanOrEqual(2)
        expect(flecks).toBeLessThanOrEqual(4)
        const ripples = tileArt(Tile.Water, x, y).length
        expect(ripples).toBeGreaterThanOrEqual(1)
        expect(ripples).toBeLessThanOrEqual(2)
      }
    }
    // Variety: not every grass tile looks the same.
    const kinds = new Set(Array.from({ length: 100 }, (_, i) => JSON.stringify(tileArt(Tile.Grass, i % 10, Math.floor(i / 10)))))
    expect(kinds.size).toBeGreaterThan(5)
  })

  it('building art stays on its footprint, and every kind looks different', () => {
    const looks = new Set<string>()
    for (const kind of BUILDING_KINDS) {
      for (const size of [2, 3, 4]) expect(inside(buildingArt(kind, size), size), `${kind} ${size}`).toBe(true)
      const shapes = buildingArt(kind, 3)
      expect(shapes.length, kind).toBeGreaterThan(0)
      looks.add(JSON.stringify(shapes))
    }
    expect(looks.size).toBe(BUILDING_KINDS.length)
    expect(BUILDING_KINDS.length).toBe(11)
  })
})
