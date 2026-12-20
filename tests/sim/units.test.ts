// Tests for units: starting units, move orders, group spreading and movement.
import { describe, it, expect } from 'vitest'
import type { Command } from '../../src/sim/commands.ts'
import { nearestWalkable } from '../../src/sim/pathfinding.ts'
import { createRng } from '../../src/sim/rng.ts'
import { isWalkable, Tile } from '../../src/sim/terrain.ts'
import { formationTiles } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = (seed = 1) => createWorld({ seed, mapWidth: 64, mapHeight: 64 })

/** A move order for player 0. */
const move = (unitIds: number[], x: number, y: number): Command => ({ type: 'move', player: 0, unitIds, target: { x, y } })

/** Steps `world` `n` times with no commands. */
function run(world: World, n: number): World {
  for (let i = 0; i < n; i++) world = step(world)
  return world
}

const unit = (w: World, id: number) => w.units.find((u) => u.id === id)!

describe('units', () => {
  it('starts with 5 player workers on row 8', () => {
    const w = newWorld()
    expect(w.units.map((u) => u.id)).toEqual([1, 2, 3, 4, 5])
    expect(w.units.map((u) => [u.x, u.y])).toEqual([[6.5, 8.5], [7.5, 8.5], [8.5, 8.5], [9.5, 8.5], [10.5, 8.5]])
    expect(w.units.every((u) => u.owner === 0 && u.kind === 'worker' && u.path.length === 0)).toBe(true)
  })

  it('moves a worker to the target over time', () => {
    let w = step(newWorld(), [move([1], 12.5, 8.5)])
    w = run(w, Math.ceil(6 / 0.125) + 2)
    expect([unit(w, 1).x, unit(w, 1).y]).toEqual([12.5, 8.5])
    expect(unit(w, 1).path).toEqual([])
  })

  it('never stands inside forest or water', () => {
    const rng = createRng(99)
    let w = newWorld(3)
    for (let t = 0; t < 2000; t++) {
      const commands = t % 100 === 0 ? [move([1, 2, 3, 4, 5], rng.int(0, 63) + 0.5, rng.int(0, 63) + 0.5)] : []
      w = step(w, commands)
      for (const u of w.units) expect(isWalkable(w.terrain, Math.floor(u.x), Math.floor(u.y))).toBe(true)
    }
  })

  it('sends units ordered outside the map to the nearest reachable tile', () => {
    let w = step(newWorld(), [move([1], -10, -10)])
    w = run(w, 2000)
    const expected = nearestWalkable(w.terrain, { x: 0, y: 0 }, { x: 6, y: 8 })!
    expect([unit(w, 1).x, unit(w, 1).y]).toEqual([expected.x + 0.5, expected.y + 0.5])
  })

  it('sends units ordered onto water to the nearest reachable tile', () => {
    const w0 = newWorld(3)
    const water = w0.terrain.tiles.indexOf(Tile.Water)
    expect(water).toBeGreaterThanOrEqual(0)
    const target = { x: water % 64, y: Math.floor(water / 64) }
    const w = run(step(w0, [move([1], target.x + 0.5, target.y + 0.5)]), 2000)
    const expected = nearestWalkable(w.terrain, target, { x: 6, y: 8 })!
    expect([unit(w, 1).x, unit(w, 1).y]).toEqual([expected.x + 0.5, expected.y + 0.5])
  })

  it('gives 30 units ordered to one point 30 different walkable tiles', () => {
    const t = newWorld(3).terrain
    const tiles = formationTiles(t, { x: 30, y: 30 }, 30, { x: 8, y: 8 })
    expect(tiles).toHaveLength(30)
    expect(new Set(tiles.map((p) => `${p.x},${p.y}`)).size).toBe(30)
    for (const p of tiles) expect(isWalkable(t, p.x, p.y)).toBe(true)
  })

  it('replaces the current path when a new order arrives', () => {
    let w = run(step(newWorld(), [move([1], 12.5, 8.5)]), 4)
    w = step(w, [move([1], 6.5, 4.5)])
    expect(unit(w, 1).path.at(-1)).toEqual({ x: 6, y: 4 })
    w = run(w, 400)
    expect([unit(w, 1).x, unit(w, 1).y]).toEqual([6.5, 4.5])
  })

  it("ignores unknown unit ids and other players' units", () => {
    const w = newWorld()
    const ignored = step(w, [move([99], 12.5, 8.5), { type: 'move', player: 1, unitIds: [1, 2], target: { x: 12.5, y: 8.5 } }])
    expect(ignored).toEqual(step(w))
  })

  it('is identical for the same seed and commands after 500 ticks', () => {
    const play = () => {
      let w = newWorld(5)
      for (let t = 0; t < 500; t++) w = step(w, t % 50 === 0 ? [move([1, 2, 3, 4, 5], 10 + (t % 30), 20.5)] : [])
      return w
    }
    expect(play()).toEqual(play())
  })
})
