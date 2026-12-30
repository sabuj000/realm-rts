// Tests for terrain generation: determinism, a clear start area, a sensible
// amount of obstacles, and every grass tile reachable from the start.
import { describe, it, expect } from 'vitest'
import { createRng } from '../../src/sim/rng.ts'
import { ENEMY_START, generateTerrain, isWalkable, PLAYER_START, START_CLEAR_RADIUS, Tile, type Terrain } from '../../src/sim/terrain.ts'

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

  /** Counts tiles of `type` whose distance from the start is 7 to 11. */
  const nearStart = (t: Terrain, type: number) => {
    let n = 0
    t.tiles.forEach((v, i) => {
      const d = Math.hypot((i % t.width) - PLAYER_START.x, Math.floor(i / t.width) - PLAYER_START.y)
      if (v === type && d >= 7 && d <= 11) n++
    })
    return n
  }

  it.each(SEEDS)('places berries, stone and gold 7–11 tiles from the start (seed %s)', (seed) => {
    const t = make(seed)
    expect(nearStart(t, Tile.Berries)).toBeGreaterThanOrEqual(6)
    expect(nearStart(t, Tile.Stone)).toBeGreaterThanOrEqual(4)
    expect(nearStart(t, Tile.Gold)).toBeGreaterThanOrEqual(4)
  })

  it.each(SEEDS)('every resource tile touches a grass tile reachable from the start (seed %s)', (seed) => {
    const t = make(seed)
    const seen = reachable(t)
    t.tiles.forEach((v, i) => {
      if (v !== Tile.Berries && v !== Tile.Stone && v !== Tile.Gold) return
      const x = i % t.width
      const y = Math.floor(i / t.width)
      const touches = MOVES.some(([dx, dy]) => isWalkable(t, x + dx, y + dy) && seen.has((y + dy) * t.width + x + dx))
      expect(touches).toBe(true)
    })
  })

  describe('with an enemy start', () => {
    const enemy = ENEMY_START(64, 64)!
    const makeBoth = (seed: number) => generateTerrain(64, 64, createRng(seed), PLAYER_START, [enemy])

    it('puts the enemy start in the far corner, and none on small maps', () => {
      expect(enemy).toEqual({ x: 55, y: 55 })
      expect(ENEMY_START(39, 64)).toBeNull()
    })

    it.each(SEEDS)('the enemy start is clear and reachable from the player start (seed %s)', (seed) => {
      const t = makeBoth(seed)
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        if (Math.hypot(x - enemy.x, y - enemy.y) <= START_CLEAR_RADIUS) expect(t.tiles[y * 64 + x]).not.toBe(Tile.Forest)
      }
      expect(reachable(t).has(enemy.y * 64 + enemy.x)).toBe(true)
    })

    it.each(SEEDS)('the enemy start gets berries, stone and gold 7–11 tiles away (seed %s)', (seed) => {
      const t = makeBoth(seed)
      const near = (type: number) => {
        let n = 0
        t.tiles.forEach((v, i) => {
          const d = Math.hypot((i % 64) - enemy.x, Math.floor(i / 64) - enemy.y)
          if (v === type && d >= 7 && d <= 11) n++
        })
        return n
      }
      expect(near(Tile.Berries)).toBeGreaterThanOrEqual(6)
      expect(near(Tile.Stone)).toBeGreaterThanOrEqual(4)
      expect(near(Tile.Gold)).toBeGreaterThanOrEqual(4)
      expect(nearStart(t, Tile.Berries)).toBeGreaterThanOrEqual(6)
    })
  })

  it.each([1, 2, 3, 4, 5])('keep points are clear, reachable and unstocked (seed %s)', (seed) => {
    const keep = [{ x: 32, y: 50 }, { x: 50, y: 22 }]
    const t = generateTerrain(64, 64, createRng(seed), PLAYER_START, [], keep)
    const reach = reachable(t)
    for (const k of keep) {
      expect(t.tiles[k.y * t.width + k.x]).toBe(Tile.Grass)
      expect(reach.has(k.y * t.width + k.x)).toBe(true)
      for (let y = k.y - 3; y <= k.y + 3; y++) for (let x = k.x - 3; x <= k.x + 3; x++) {
        expect([Tile.Berries, Tile.Stone, Tile.Gold]).not.toContain(t.tiles[y * t.width + x])
      }
    }
  })

  it('no keep points leave the map as it was', () => {
    expect(generateTerrain(64, 64, createRng(9), PLAYER_START, [], []).tiles).toEqual(make(9).tiles)
  })
})
