// Tests for terrain generation: determinism, a clear start area, a sensible
// amount of obstacles, and every grass tile reachable from the start.
import { describe, it, expect } from 'vitest'
import { createRng } from '../../src/sim/rng.ts'
import { generateTerrain, isWalkable, PLAYER_START, START_CLEAR_RADIUS, Tile, type Terrain } from '../../src/sim/terrain.ts'

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const make = (seed: number) => generateTerrain(64, 64, createRng(seed), PLAYER_START)

/** Every 8-direction move as [dx, dy]. */
const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** Independent breadth-first search: indexes of tiles reachable from the start without cutting corners. */
function reachable(t: Terrain): Set<number> {
  const seen = new Set<number>([PLAYER_START.y * t.width + PLAYER_START.x])
  const queue = [PLAYER_START]
  while (queue.length > 0) {
    const p = queue.shift()!
    for (const [dx, dy] of MOVES) {
      const x = p.x + dx
      const y = p.y + dy
      if (!isWalkable(t, x, y)) continue
      if (dx !== 0 && dy !== 0 && (!isWalkable(t, p.x + dx, p.y) || !isWalkable(t, p.x, p.y + dy))) continue
      const i = y * t.width + x
      if (!seen.has(i)) { seen.add(i); queue.push({ x, y }) }
    }
  }
  return seen
}

describe('terrain', () => {
  it('is identical for the same seed', () => {
    expect(make(7).tiles).toEqual(make(7).tiles)
  })
  it('differs between seeds', () => {
    expect(make(1).tiles).not.toEqual(make(2).tiles)
  })
  it.each(SEEDS)('keeps the start area clear (seed %s)', (seed) => {
    const t = make(seed)
    for (let y = 0; y < t.height; y++) {
      for (let x = 0; x < t.width; x++) {
        if (Math.hypot(x - PLAYER_START.x, y - PLAYER_START.y) <= START_CLEAR_RADIUS) {
          expect(t.tiles[y * t.width + x]).toBe(Tile.Grass)
        }
      }
    }
  })
  it.each(SEEDS)('has some but not too many obstacles (seed %s)', (seed) => {
    const t = make(seed)
    const blocked = t.tiles.filter((v) => v !== Tile.Grass).length / t.tiles.length
    expect(blocked).toBeGreaterThan(0.05)
    expect(blocked).toBeLessThan(0.45)
  })
  it.each(SEEDS)('can reach every grass tile from the start (seed %s)', (seed) => {
    const t = make(seed)
    const seen = reachable(t)
    t.tiles.forEach((v, i) => {
      if (v === Tile.Grass) expect(seen.has(i)).toBe(true)
    })
  })
  it('isWalkable is false outside the map', () => {
    const t = make(1)
    expect(isWalkable(t, -1, 0)).toBe(false)
    expect(isWalkable(t, 64, 0)).toBe(false)
    expect(isWalkable(t, 0, 64)).toBe(false)
  })
})
