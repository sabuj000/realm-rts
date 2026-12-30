// Tests for training: the town center's queue, population limits and where new workers appear.
import { describe, it, expect } from 'vitest'
import { buildingStats, footprint, isBeside, isComplete, populationCap } from '../../src/sim/buildings.ts'
import type { Command } from '../../src/sim/commands.ts'
import { isWalkable } from '../../src/sim/terrain.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A 64×64 world with only the player's units and no computer opponent, so counts are the player's alone. */
const newWorld = (): World => {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return { ...w, units: w.units.filter((u) => u.owner === 0), opponents: [] }
}
const train = (buildingId = 6, player = 0): Command => ({ type: 'train', player, buildingId, kind: 'worker' })
const tc = (w: World) => w.buildings.find((b) => b.id === 6)!

/** Steps `world` `n` times with no commands. */
function run(world: World, n: number): World {
  for (let i = 0; i < n; i++) world = step(world)
  return world
}

/** `w` with a finished house at (10, 10), raising the cap to 10, and `food` food. */
function withHouse(w: World, food = 200): World {
  const placed = step(w, [{ type: 'build', player: 0, kind: 'house', x: 10, y: 10, workerIds: [] }])
  return {
    ...placed,
    players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...placed.players[0]!.stock, food } }],
    buildings: placed.buildings.map((b) => (b.kind === 'house' ? { ...b, progress: buildingStats('house').buildTicks } : b)),
  }
}

describe('training', () => {
  it('training a worker costs 50 food and adds a worker after 240 ticks', () => {
    const w0 = withHouse(newWorld())
    expect(populationCap(w0, 0)).toBe(10)
    const w1 = step(w0, [train()])
    expect(w1.players[0]!.stock.food).toBe(150)
    expect(tc(w1).queue).toEqual([{ kind: 'worker', ticksLeft: 239 }])
    const before = run(w1, 238)
    expect(before.units).toHaveLength(5)
    const after = step(before)
    expect(after.units).toHaveLength(6)
    const worker = after.units[5]!
    expect(worker).toMatchObject({ id: w0.nextId, owner: 0, kind: 'worker', path: [], task: { type: 'idle' }, carrying: null })
    expect(after.nextId).toBe(w0.nextId + 1)
    expect(tc(after).queue).toEqual([])
  })

  it('a sixth item is refused and costs nothing', () => {
    let w = withHouse(newWorld(), 1000)
    w = step(w, [train(), train(), train(), train(), train()])
    expect(tc(w).queue).toHaveLength(5)
    expect(w.players[0]!.stock.food).toBe(750)
    const sixth = step(w, [train()])
    expect(sixth).toEqual(step(w))
  })

  it('training pauses at the population cap and resumes when a house completes', () => {
    let w = step(newWorld(), [train()])
    expect(w.players[0]!.stock.food).toBe(150)
    w = run(w, 500)
    expect(tc(w).queue).toEqual([{ kind: 'worker', ticksLeft: 240 }])
    expect(w.units).toHaveLength(5)
    w = step(w, [{ type: 'build', player: 0, kind: 'house', x: 10, y: 10, workerIds: [1, 2, 3, 4, 5] }])
    const house = w.buildings.find((b) => b.kind === 'house')!.id
    while (!isComplete(w.buildings.find((b) => b.id === house)!)) w = step(w)
    w = run(w, 240)
    expect(w.units).toHaveLength(6)
    expect(w.players[0]!.stock.food).toBe(150)
  })

  it('cancelling refunds 50 food', () => {
    let w = step(withHouse(newWorld()), [train(), train()])
    w = step(w, [{ type: 'cancelTrain', player: 0, buildingId: 6, index: 1 }])
    expect(w.players[0]!.stock.food).toBe(150)
    expect(tc(w).queue).toHaveLength(1)
    w = step(w, [{ type: 'cancelTrain', player: 0, buildingId: 6, index: 0 }])
    expect(w.players[0]!.stock.food).toBe(200)
    expect(tc(w).queue).toEqual([])
    for (const command of [
      { type: 'cancelTrain', player: 0, buildingId: 6, index: 0 },
      { type: 'cancelTrain', player: 1, buildingId: 6, index: 0 },
    ] as const) expect(step(w, [command])).toEqual(step(w))
  })

  it('a new worker appears on a free walkable tile next to the town center', () => {
    let w = step(withHouse(newWorld()), [train(), train()])
    w = run(w, 480)
    expect(w.units).toHaveLength(7)
    const fresh = w.units.slice(5)
    // The tile nearest the bottom-centre first, then the next free one (ties to the lower x).
    expect(fresh.map((u) => [u.x, u.y])).toEqual([[8.5, 7.5], [7.5, 7.5]])
    const tiles = new Set(w.units.map((u) => `${Math.floor(u.x)},${Math.floor(u.y)}`))
    expect(tiles.size).toBe(7)
    for (const u of fresh) {
      expect(isWalkable(w.terrain, Math.floor(u.x), Math.floor(u.y))).toBe(true)
      expect(isBeside(footprint(tc(w)), { x: Math.floor(u.x), y: Math.floor(u.y) })).toBe(true)
    }
  })

  it('train orders on an unfinished building or someone else\'s building change nothing', () => {
    const w = withHouse(newWorld())
    const unfinished: World = { ...w, buildings: w.buildings.map((b) => (b.id === 6 ? { ...b, progress: 10 } : b)) }
    const house = w.buildings.find((b) => b.kind === 'house')!.id
    const broke: World = { ...w, players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...w.players[0]!.stock, food: 49 } }] }
    for (const [world, command] of [[unfinished, train()], [w, train(6, 1)], [w, train(house)], [broke, train()], [w, train(99)]] as const) {
      expect(step(world, [command])).toEqual(step(world))
    }
  })

  it('finished units are counted', () => {
    const w0 = withHouse(newWorld())
    expect(w0.players[0]!.trained).toEqual({})
    const done = run(step(w0, [train()]), 240)
    expect(done.players[0]!.trained).toEqual({ worker: 1 })
  })
})
