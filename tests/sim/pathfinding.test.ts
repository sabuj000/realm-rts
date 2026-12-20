// Tests for A* pathfinding and the nearest-reachable-tile search.
import { describe, it, expect } from 'vitest'
import { findPath, nearestWalkable } from '../../src/sim/pathfinding.ts'
import { createRng } from '../../src/sim/rng.ts'
import { generateTerrain, isWalkable, PLAYER_START, Tile, type Terrain, type TilePoint } from '../../src/sim/terrain.ts'

/** Builds terrain from text rows: `.` is grass, `#` is forest. */
function grid(rows: string[]): Terrain {
  const height = rows.length
  const width = rows[0]!.length
  const tiles = new Uint8Array(width * height)
  rows.forEach((row, y) => [...row].forEach((c, x) => { tiles[y * width + x] = c === '#' ? Tile.Forest : Tile.Grass }))
  return { width, height, tiles }
}

const p = (x: number, y: number): TilePoint => ({ x, y })

describe('findPath', () => {
  it('goes straight on open ground', () => {
    expect(findPath(grid(['.....']), p(0, 0), p(4, 0))).toEqual([p(1, 0), p(2, 0), p(3, 0), p(4, 0)])
  })
  it('returns an empty path when already there', () => {
    expect(findPath(grid(['...']), p(1, 0), p(1, 0))).toEqual([])
  })
  it('walks around a wall', () => {
    const t = grid(['.#...', '.#.#.', '...#.'])
    const path = findPath(t, p(0, 0), p(4, 0))!
    expect(path.at(-1)).toEqual(p(4, 0))
    let prev = p(0, 0)
    for (const step of path) {
      expect(isWalkable(t, step.x, step.y)).toBe(true)
      expect(Math.max(Math.abs(step.x - prev.x), Math.abs(step.y - prev.y))).toBe(1)
      prev = step
    }
  })
  it('never cuts a corner', () => {
    expect(findPath(grid(['.#', '#.']), p(0, 0), p(1, 1))).toBeNull()
  })
  it('returns null for a blocked, outside or unreachable goal', () => {
    const t = grid(['..#.', '..#.'])
    expect(findPath(t, p(0, 0), p(2, 0))).toBeNull()
    expect(findPath(t, p(0, 0), p(9, 9))).toBeNull()
    expect(findPath(t, p(0, 0), p(3, 0))).toBeNull()
  })
  it('is deterministic', () => {
    const t = grid(['.....', '.#.#.', '.....', '.#.#.', '.....'])
    expect(findPath(t, p(0, 0), p(4, 4))).toEqual(findPath(t, p(0, 0), p(4, 4)))
  })
  it('is fast enough for 300 paths on a 64×64 map', () => {
    const t = generateTerrain(64, 64, createRng(1), PLAYER_START)
    const rng = createRng(2)
    const randomGrass = (): TilePoint => {
      for (;;) {
        const q = p(rng.int(0, 63), rng.int(0, 63))
        if (isWalkable(t, q.x, q.y)) return q
      }
    }
    const started = performance.now()
    for (let i = 0; i < 300; i++) expect(findPath(t, randomGrass(), randomGrass())).not.toBeNull()
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

describe('nearestWalkable', () => {
  it('picks the closest reachable tile, smaller y first on a tie', () => {
    expect(nearestWalkable(grid(['...', '.##', '.##']), p(2, 2), p(0, 0))).toEqual(p(2, 0))
  })
  it('returns the point itself when it is reachable', () => {
    expect(nearestWalkable(grid(['...']), p(2, 0), p(0, 0))).toEqual(p(2, 0))
  })
  it('handles a point outside the map', () => {
    expect(nearestWalkable(grid(['...']), p(-5, -5), p(2, 0))).toEqual(p(0, 0))
  })
  it('returns null when the start is blocked', () => {
    expect(nearestWalkable(grid(['#..']), p(2, 0), p(0, 0))).toBeNull()
  })
})
