// Tests for gathering: workers collect resources, carry them to drop-offs, and tiles run out.
import { describe, it, expect } from 'vitest'
import { buildingStats, footprint, isBeside, placementProblem, type BuildingKind } from '../../src/sim/buildings.ts'
import type { Command } from '../../src/sim/commands.ts'
import { findPathToRect, reachableFrom } from '../../src/sim/pathfinding.ts'
import { PLAYER_START, Tile, type TilePoint } from '../../src/sim/terrain.ts'
import type { Unit } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A 64×64 world with only the player's units and no computer opponent, so totals are the player's alone. */
const newWorld = (seed = 1): World => {
  const w = createWorld({ seed, mapWidth: 64, mapHeight: 64 })
  return { ...w, units: w.units.filter((u) => u.owner === 0), opponents: [] }
}
const gather = (workerIds: number[], p: TilePoint, player = 0): Command => ({ type: 'gather', player, workerIds, x: p.x, y: p.y })
const unit = (w: World, id: number) => w.units.find((u) => u.id === id)!
const tileAt = (w: World, p: TilePoint) => w.terrain.tiles[p.y * w.mapWidth + p.x]
const d2 = (a: TilePoint, b: TilePoint) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const tileOf = (u: Unit) => ({ x: Math.floor(u.x), y: Math.floor(u.y) })

/** Tiles of `type` that a worker at the start can walk up to, nearest to `from` first. */
function tilesOf(w: World, type: number, from: TilePoint = PLAYER_START): TilePoint[] {
  const reach = reachableFrom(w.terrain, PLAYER_START)
  const found: TilePoint[] = []
  for (let i = 0; i < w.terrain.tiles.length; i++) {
    if (w.terrain.tiles[i] !== type) continue
    const p = { x: i % w.mapWidth, y: Math.floor(i / w.mapWidth) }
    const open = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => {
      const x = p.x + dx!
      const y = p.y + dy!
      return x >= 0 && y >= 0 && x < w.mapWidth && y < w.mapHeight && reach[y * w.mapWidth + x] === 1
    })
    if (open) found.push(p)
  }
  return found.sort((a, b) => d2(a, from) - d2(b, from) || a.y - b.y || a.x - b.x)
}

/** The free spot for a `kind` building nearest to `near`. */
function spotNear(w: World, kind: BuildingKind, near: TilePoint): TilePoint {
  const spots: TilePoint[] = []
  for (let y = near.y - 6; y <= near.y + 6; y++) for (let x = near.x - 6; x <= near.x + 6; x++) {
    if (placementProblem(w, 0, kind, x, y) === null) spots.push({ x, y })
  }
  spots.sort((a, b) => d2(a, near) - d2(b, near) || a.y - b.y || a.x - b.x)
  return spots[0]!
}

/** `w` with a finished `kind` building added at `at` for player 0. */
function withComplete(w: World, kind: BuildingKind, at: TilePoint): World {
  const placed = step(w, [{ type: 'build', player: 0, kind, x: at.x, y: at.y, workerIds: [] }])
  const id = placed.nextId - 1
  return { ...placed, buildings: placed.buildings.map((b) => (b.id === id ? { ...b, progress: buildingStats(kind).buildTicks } : b)) }
}

/** Steps until `done` holds, at most `limit` ticks; returns the world and the ticks taken. */
function until(w: World, done: (w: World) => boolean, limit = 10000): { world: World; ticks: number } {
  for (let t = 0; t < limit; t++) {
    if (done(w)) return { world: w, ticks: t }
    w = step(w)
  }
  throw new Error('condition never met')
}

describe('gathering', () => {
  it('a worker gathers 10 berries and delivers them to the town center', () => {
    const w0 = newWorld()
    const bush = tilesOf(w0, Tile.Berries)[0]!
    const start = tileOf(unit(w0, 1))
    const out = findPathToRect(w0.terrain, start, { x: bush.x, y: bush.y, w: 1, h: 1 })!
    const besideBush = out[out.length - 1] ?? start
    const back = findPathToRect(w0.terrain, besideBush, footprint(w0.buildings[0]!))!
    const steps = out.length + back.length
    const { world, ticks } = until(step(w0, [gather([1], bush)]), (w) => w.players[0]!.stock.food > 200)
    expect(world.players[0]!.stock.food).toBe(210)
    expect(ticks + 1).toBeGreaterThanOrEqual(80 + steps * 8)
    expect(ticks + 1).toBeLessThanOrEqual(80 + steps * 12 + 4)
    expect(unit(world, 1).carrying).toBeNull()
    expect(unit(world, 1).task).toMatchObject({ type: 'gather', kind: 'food' })
  })

  it('wood goes to the nearest lumber camp rather than a farther town center', () => {
    let w = newWorld()
    const tree = tilesOf(w, Tile.Forest).find((p) => d2(p, PLAYER_START) >= 14 * 14)!
    w = { ...w, players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...w.players[0]!.stock, wood: 1000 } }] }
    const camp = spotNear(w, 'lumberCamp', tree)
    w = withComplete(w, 'lumberCamp', camp)
    const { world } = until(step(w, [gather([1], tree)]), (w) => w.players[0]!.stock.wood > 900)
    expect(isBeside(footprint({ kind: 'lumberCamp', ...camp }), tileOf(unit(world, 1)))).toBe(true)
  })

  it('a forest tile disappears after 100 wood and its gatherer moves to the next tree', () => {
    const w0 = newWorld()
    const tree = tilesOf(w0, Tile.Forest)[0]!
    const i = tree.y * 64 + tree.x
    let w = step(w0, [gather([1], tree)])
    for (let t = 0; t < 20000 && tileAt(w, tree) === Tile.Forest; t++) {
      expect(w.taken.get(i) ?? 0).toBeLessThan(100)
      w = step(w)
    }
    expect(tileAt(w, tree)).toBe(Tile.Grass)
    expect(w.taken.has(i)).toBe(false)
    const delivered = w.players[0]!.stock.wood - 200 + (unit(w, 1).carrying?.amount ?? 0)
    expect(delivered).toBe(100)
    w = step(w)
    const task = unit(w, 1).task
    expect(task.type).toBe('gather')
    if (task.type !== 'gather') return
    expect(task.target).not.toEqual(tree)
    expect(tileAt(w, task.target)).toBe(Tile.Forest)
    expect(d2(task.target, tree)).toBeLessThanOrEqual(64)
  })

  it('two workers on one stone tile never take more than 250 in total', () => {
    const w0 = newWorld()
    const stone = tilesOf(w0, Tile.Stone)[0]!
    const stoneTiles = w0.terrain.tiles.filter((t) => t === Tile.Stone).length
    let w = step(w0, [gather([1, 2], stone)])
    for (let t = 0; t < 6000; t++) {
      w = step(w)
      if (t % 50 !== 0 && tileAt(w, stone) === Tile.Stone) continue
      // Everything gathered is in the stock or being carried, and matches what the tiles lost.
      const got = w.players[0]!.stock.stone - 150 + w.units.reduce((s, u) => s + (u.carrying?.kind === 'stone' ? u.carrying.amount : 0), 0)
      let lost = (stoneTiles - w.terrain.tiles.filter((t) => t === Tile.Stone).length) * 250
      for (const [index, n] of w.taken) if (w.terrain.tiles[index] === Tile.Stone) lost += n
      expect(got).toBe(lost)
      expect(w.taken.get(stone.y * 64 + stone.x) ?? 0).toBeLessThanOrEqual(250)
    }
    expect(tileAt(w, stone)).toBe(Tile.Grass)
  })

  it('a worker with no reachable drop-off goes idle and keeps its load', () => {
    const w0 = newWorld()
    const bush = tilesOf(w0, Tile.Berries)[0]!
    // The town center now belongs to player 1, so player 0 has nowhere to drop off.
    const w1: World = { ...w0, buildings: w0.buildings.map((b) => ({ ...b, owner: 1 })) }
    const { world } = until(step(w1, [gather([1], bush)]), (w) => unit(w, 1).task.type === 'idle', 2000)
    expect(unit(world, 1).carrying).toEqual({ kind: 'food', amount: 10 })
    expect(unit(run(world, 100), 1)).toEqual(unit(world, 1))
  })

  it('a farm gives 300 food then disappears', () => {
    let w = newWorld()
    const at = spotNear(w, 'farm', { x: 8, y: 11 })
    w = withComplete(w, 'farm', at)
    const id = w.nextId - 1
    const { world } = until(step(w, [gather([1], at)]), (w) => !w.buildings.some((b) => b.id === id), 20000)
    const food = world.players[0]!.stock.food - 200 + (unit(world, 1).carrying?.amount ?? 0)
    expect(food).toBe(300)
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) expect(tileAt(world, { x: at.x + dx, y: at.y + dy })).toBe(Tile.Grass)
    const later = run(world, 200)
    expect(later.players[0]!.stock.food).toBe(500)
    expect(unit(later, 1).task).toEqual({ type: 'idle' })
  })

  it('a move order cancels gathering but keeps the load', () => {
    const w0 = newWorld()
    const bush = tilesOf(w0, Tile.Berries)[0]!
    const { world } = until(step(w0, [gather([1], bush)]), (w) => (unit(w, 1).carrying?.amount ?? 0) >= 3)
    const load = unit(world, 1).carrying
    const w = run(step(world, [{ type: 'move', player: 0, unitIds: [1], target: { x: 8.5, y: 10.5 } }]), 200)
    expect(unit(w, 1).task).toEqual({ type: 'idle' })
    expect(unit(w, 1).carrying).toEqual(load)
  })

  it('a construct order on a drop-off delivers the load', () => {
    const w0 = newWorld()
    const loaded: World = { ...w0, units: w0.units.map((u) => (u.id === 1 ? { ...u, carrying: { kind: 'wood', amount: 7 } } : u)) }
    const w = run(step(loaded, [{ type: 'construct', player: 0, buildingId: 6, workerIds: [1, 2] }]), 100)
    expect(w.players[0]!.stock.wood).toBe(207)
    expect(unit(w, 1).carrying).toBeNull()
    expect(unit(w, 1).task).toEqual({ type: 'idle' })
    expect(unit(w, 2)).toEqual(unit(run(loaded, 101), 2)) // nothing to deliver, so worker 2 ignores the order
  })

  it('gather orders for another player\'s workers or on grass change nothing', () => {
    const w = newWorld()
    const bush = tilesOf(w, Tile.Berries)[0]!
    for (const command of [gather([1], bush, 1), gather([1], { x: 8, y: 10 }), gather([1], { x: -3, y: 70 }), gather([99], bush)]) {
      expect(step(w, [command])).toEqual(step(w))
    }
  })

  it('20 workers gathering for 6000 ticks is deterministic', () => {
    const play = () => {
      const w0 = newWorld()
      const extra: Unit[] = Array.from({ length: 15 }, (_, i) => ({
        id: 7 + i, owner: 0, kind: 'worker', x: 4.5 + (i % 9), y: 10.5 + Math.floor(i / 9), path: [], task: { type: 'idle' }, carrying: null, hp: 25,
      }))
      let w: World = { ...w0, units: [...w0.units, ...extra], nextId: 22 }
      const ids = w.units.map((u) => u.id)
      const targets = [tilesOf(w, Tile.Berries)[0]!, tilesOf(w, Tile.Forest)[0]!, tilesOf(w, Tile.Stone)[0]!, tilesOf(w, Tile.Gold)[0]!]
      w = step(w, targets.map((p, k) => gather(ids.filter((_, i) => i % 4 === k), p)))
      return run(w, 6000)
    }
    const a = play()
    expect(a.players[0]!.stock).not.toEqual({ food: 200, wood: 200, stone: 150, gold: 100 })
    expect(a).toEqual(play())
  })

  it('deliveries add to gathered', () => {
    const w0 = newWorld()
    const tree = tilesOf(w0, Tile.Forest)[0]!
    const { world } = until(step(w0, [gather([1], tree)]), (w) => w.players[0]!.stock.wood > 200)
    const gained = world.players[0]!.stock.wood - w0.players[0]!.stock.wood
    expect(world.players[0]!.gathered).toEqual({ food: 0, wood: gained, gold: 0, stone: 0 })
  })
})

/** Steps `world` `n` times with no commands. */
function run(world: World, n: number): World {
  for (let i = 0; i < n; i++) world = step(world)
  return world
}
