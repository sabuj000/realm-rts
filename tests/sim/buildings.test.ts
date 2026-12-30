// Tests for buildings: the starting town center, placement, construction and population.
import { describe, it, expect } from 'vitest'
import { footprint, isComplete, placementProblem, population, populationCap, type BuildingKind } from '../../src/sim/buildings.ts'
import type { Command } from '../../src/sim/commands.ts'
import { Tile } from '../../src/sim/terrain.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A 64×64 world with only the player's units and no computer opponent, so totals are the player's alone. */
const newWorld = (seed = 1): World => {
  const w = createWorld({ seed, mapWidth: 64, mapHeight: 64 })
  return { ...w, units: w.units.filter((u) => u.owner === 0), opponents: [] }
}

/** A build order for player 0. */
const build = (kind: BuildingKind, x: number, y: number, workerIds: number[] = []): Command =>
  ({ type: 'build', player: 0, kind, x, y, workerIds })

/** Steps `world` `n` times with no commands. */
function run(world: World, n: number): World {
  for (let i = 0; i < n; i++) world = step(world)
  return world
}

const tileAt = (w: World, x: number, y: number) => w.terrain.tiles[y * w.mapWidth + x]
const buildingById = (w: World, id: number) => w.buildings.find((b) => b.id === id)!

/** First tile of `type` whose 2×2 square starting there stays on the map. */
function firstTile(w: World, type: number): { x: number; y: number } {
  for (let i = 0; i < w.terrain.tiles.length; i++) {
    const x = i % w.mapWidth
    const y = Math.floor(i / w.mapWidth)
    if (w.terrain.tiles[i] === type && x < w.mapWidth - 1 && y < w.mapHeight - 1) return { x, y }
  }
  throw new Error('no such tile')
}

/** Places a house at (10, 10) (building 13) with `workers` and returns the ticks until it is complete. */
function ticksToBuild(workers: number[]): { ticks: number; world: World } {
  let w = step(newWorld(), [build('house', 10, 10, workers)])
  let ticks = 1
  while (!isComplete(buildingById(w, 13))) {
    w = step(w)
    ticks++
    if (ticks > 2000) throw new Error('never finished')
  }
  return { ticks, world: w }
}

describe('buildings', () => {
  it('starts with a complete town center and cap 5', () => {
    const w = newWorld()
    expect(w.buildings[0]).toEqual({ id: 6, owner: 0, kind: 'townCenter', x: 7, y: 4, progress: 1200, queue: [], hp: 1600 })
    expect(isComplete(w.buildings[0]!)).toBe(true)
    for (let y = 4; y <= 6; y++) for (let x = 7; x <= 9; x++) expect(tileAt(w, x, y)).toBe(Tile.Building)
    expect(w.nextId).toBe(13) // 7 is the enemy town center, 8–12 its workers
    expect(populationCap(w, 0)).toBe(5)
    expect(population(w, 0)).toBe(5)
  })

  it('placing a house spends 30 wood and blocks its tiles', () => {
    const w0 = newWorld()
    expect(placementProblem(w0, 0, 'house', 10, 10)).toBeNull()
    const w = step(w0, [build('house', 10, 10)])
    expect(w.players[0]!.stock.wood).toBe(170)
    expect(buildingById(w, 13)).toEqual({ id: 13, owner: 0, kind: 'house', x: 10, y: 10, progress: 0, queue: [], hp: 500 })
    expect(w.nextId).toBe(14)
    for (const [x, y] of [[10, 10], [11, 10], [10, 11], [11, 11]] as const) expect(tileAt(w, x, y)).toBe(Tile.Building)
    expect(tileAt(w0, 10, 10)).toBe(Tile.Grass) // the old world's terrain is untouched
  })

  it('gives a farm its food', () => {
    const w = step(newWorld(), [build('farm', 10, 10)])
    expect(buildingById(w, 13).food).toBe(300)
  })

  it('placementProblem reports cost, blocked, unit and outside; invalid builds change nothing', () => {
    const w = newWorld(3)
    const broke: World = { ...w, players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...w.players[0]!.stock, wood: 29 } }] }
    const water = firstTile(w, Tile.Water)
    const forest = firstTile(w, Tile.Forest)
    const cases: [World, number, number, number, string][] = [
      [broke, 0, 10, 10, 'cost'],
      [w, 2, 10, 10, 'cost'], // player 2 has no stock in this world
      [w, 0, water.x, water.y, 'blocked'],
      [w, 0, forest.x, forest.y, 'blocked'],
      [w, 0, 8, 5, 'blocked'], // on the town center
      [w, 0, 6, 8, 'unit'], // worker 1 stands on (6, 8)
      [w, 0, 63, 10, 'outside'],
      [w, 0, -1, 10, 'outside'],
      [w, 0, 10, 63, 'outside'],
      [w, 0, 10.5, 10, 'outside'],
    ]
    for (const [world, player, x, y, problem] of cases) {
      expect(placementProblem(world, player, 'house', x, y)).toBe(problem)
      const command: Command = { type: 'build', player, kind: 'house', x, y, workerIds: [1] }
      expect(step(world, [command])).toEqual(step(world))
    }
  })

  it('one worker completes a house in 300 ticks plus walking; two workers take about half as long', () => {
    const one = ticksToBuild([5])
    expect(one.ticks).toBeGreaterThanOrEqual(300)
    expect(one.ticks).toBeLessThanOrEqual(340)
    const two = ticksToBuild([4, 5])
    expect(two.ticks).toBeGreaterThanOrEqual(150)
    expect(two.ticks).toBeLessThanOrEqual(190)
    // Builders go idle once the building is done.
    const after = step(two.world)
    for (const id of [4, 5]) expect(after.units.find((u) => u.id === id)!.task).toEqual({ type: 'idle' })
  })

  it('progress never exceeds buildTicks with 5 builders', () => {
    let w = step(newWorld(), [build('house', 10, 10, [1, 2, 3, 4, 5])])
    for (let t = 0; t < 400; t++) {
      w = step(w)
      expect(buildingById(w, 13).progress).toBeLessThanOrEqual(300)
    }
    expect(buildingById(w, 13).progress).toBe(300)
    expect(w.units.every((u) => u.task.type === 'idle')).toBe(true)
  })

  it('a completed house raises the cap to 10', () => {
    let w = step(newWorld(), [build('house', 10, 10, [4, 5])])
    expect(populationCap(w, 0)).toBe(5)
    w = run(w, 400)
    expect(populationCap(w, 0)).toBe(10)
  })

  it('construct sends idle workers to help an unfinished building', () => {
    let w = step(newWorld(), [build('house', 10, 10)])
    w = run(w, 50)
    expect(buildingById(w, 13).progress).toBe(0) // nobody is building it
    w = step(w, [{ type: 'construct', player: 0, buildingId: 13, workerIds: [1, 2] }])
    for (const id of [1, 2]) expect(w.units.find((u) => u.id === id)!.task).toEqual({ type: 'build', buildingId: 13 })
    w = run(w, 250)
    expect(isComplete(buildingById(w, 13))).toBe(true)
  })

  it('ignores construct on a complete building or someone else\'s units', () => {
    const w = newWorld()
    for (const command of [
      { type: 'construct', player: 0, buildingId: 6, workerIds: [1] },
      { type: 'construct', player: 1, buildingId: 6, workerIds: [1] },
      { type: 'construct', player: 0, buildingId: 99, workerIds: [1] },
    ] as const) expect(step(w, [command])).toEqual(step(w))
  })

  it('ignores unknown building kinds and command types without throwing', () => {
    const w = newWorld()
    for (const kind of ['toString', 'constructor', '__proto__', 'castle']) {
      const command = { type: 'build', player: 0, kind, x: 10, y: 10, workerIds: [1] } as unknown as Command
      expect(step(w, [command])).toEqual(step(w))
    }
    expect(step(w, [{ type: 'dance', player: 0 } as unknown as Command])).toEqual(step(w))
  })

  it('a raider camp or town center cannot be placed', () => {
    const w: World = { ...newWorld(), players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { food: 9999, wood: 9999, stone: 9999, gold: 9999 } }] }
    expect(placementProblem(w, 0, 'raiderCamp', 10, 10)).toBe('blocked')
    expect(placementProblem(w, 0, 'townCenter', 10, 10)).toBe('blocked')
  })

  it('a barracks costs 175 wood and is 3×3', () => {
    const w: World = { ...newWorld(), players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { food: 0, wood: 200, stone: 0, gold: 0 } }] }
    const after = step(w, [build('barracks', 11, 10)])
    expect(after.players[0]!.stock.wood).toBe(25)
    expect(footprint(after.buildings.find((b) => b.kind === 'barracks')!)).toEqual({ x: 11, y: 10, w: 3, h: 3 })
  })

  it('a finished building counts as built, a site does not', () => {
    const site = step(newWorld(), [build('house', 10, 10, [1])])
    expect(site.players[0]!.built).toEqual({})
    expect(ticksToBuild([1, 2]).world.players[0]!.built).toEqual({ house: 1 })
  })
})
