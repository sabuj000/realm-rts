// Tests for what a right-click orders, given what is selected and what is under the pointer.
import { describe, it, expect } from 'vitest'
import { ageProblemText, placementOrigin, placementProblemText, PROBLEM_TEXT, rightClickOrder, trainProblem } from '../../src/game/orders.ts'
import { createFog } from '../../src/game/fog.ts'
import { buildingStats } from '../../src/sim/buildings.ts'
import { Tile, type TilePoint } from '../../src/sim/terrain.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = () => createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })

/** The first tile of `type` on the map. */
function firstTile(w: World, type: number): TilePoint {
  const i = w.terrain.tiles.indexOf(type)
  return { x: i % w.mapWidth, y: Math.floor(i / w.mapWidth) }
}

/** `w` with a house placed at (10, 10), unfinished, as building 13. */
const withSite = (w: World) => step(w, [{ type: 'build', player: 0, kind: 'house', x: 10, y: 10, workerIds: [] }])

describe('rightClickOrder', () => {
  it('right-click on trees gives gather', () => {
    const w = newWorld()
    const tree = firstTile(w, Tile.Forest)
    expect(rightClickOrder(w, 0, [1, 2], { x: tree.x + 0.4, y: tree.y + 0.6 })).toEqual({ type: 'gather', player: 0, workerIds: [1, 2], x: tree.x, y: tree.y })
  })

  it('on a complete own farm gives gather', () => {
    const placed = step(newWorld(), [{ type: 'build', player: 0, kind: 'farm', x: 10, y: 10, workerIds: [] }])
    const w: World = { ...placed, buildings: placed.buildings.map((b) => (b.kind === 'farm' ? { ...b, progress: buildingStats('farm').buildTicks } : b)) }
    expect(rightClickOrder(w, 0, [1], { x: 11.5, y: 11.5 })).toEqual({ type: 'gather', player: 0, workerIds: [1], x: 11, y: 11 })
  })

  it('on an unfinished own building gives construct', () => {
    const w = withSite(newWorld())
    expect(rightClickOrder(w, 0, [1, 2], { x: 10.5, y: 11.2 })).toEqual({ type: 'construct', player: 0, buildingId: 13, workerIds: [1, 2] })
  })

  it('on a drop-off while carrying gives construct', () => {
    const w0 = newWorld()
    const w: World = { ...w0, units: w0.units.map((u) => (u.id === 2 ? { ...u, carrying: { kind: 'wood', amount: 4 } } : u)) }
    expect(rightClickOrder(w, 0, [1, 2], { x: 8.5, y: 5.5 })).toEqual({ type: 'construct', player: 0, buildingId: 6, workerIds: [1, 2] })
    // With empty hands, a click on the town center is just a move.
    expect(rightClickOrder(w0, 0, [1, 2], { x: 8.5, y: 5.5 })).toMatchObject({ type: 'move' })
  })

  it('on grass gives move', () => {
    expect(rightClickOrder(newWorld(), 0, [1, 3], { x: 12.25, y: 9.75 })).toEqual({ type: 'move', player: 0, unitIds: [1, 3], target: { x: 12.25, y: 9.75 } })
  })

  it('ignores other players\' units', () => {
    const w0 = newWorld()
    const w: World = { ...w0, units: w0.units.map((u) => (u.id === 2 ? { ...u, owner: 1 } : u)) }
    expect(rightClickOrder(w, 0, [1, 2], { x: 12.5, y: 9.5 })).toMatchObject({ unitIds: [1] })
    expect(rightClickOrder(w, 0, [2], { x: 12.5, y: 9.5 })).toBeNull()
  })

  it('right-click on an enemy unit gives attack', () => {
    const w0 = newWorld()
    const w: World = { ...w0, units: w0.units.map((u) => (u.id === 5 ? { ...u, owner: 1, kind: 'spearman' as const, x: 20.5, y: 20.5 } : u)) }
    expect(rightClickOrder(w, 0, [1, 2], { x: 20.6, y: 20.4 })).toEqual({ type: 'attack', player: 0, unitIds: [1, 2], target: { kind: 'unit', id: 5 } })
  })

  it('right-click on an enemy building gives attack, even for workers', () => {
    const w = newWorld()
    const camp = w.buildings.find((b) => b.owner === 1)! // the enemy town center
    expect(rightClickOrder(w, 0, [1, 2], { x: camp.x + 1.5, y: camp.y + 1.5 })).toEqual({ type: 'attack', player: 0, unitIds: [1, 2], target: { kind: 'building', id: camp.id } })
  })

  it('right-click on own units is a move', () => {
    const w = newWorld()
    const other = w.units.find((u) => u.id === 3)!
    expect(rightClickOrder(w, 0, [1], { x: other.x, y: other.y })).toMatchObject({ type: 'move', unitIds: [1] })
  })

  it('returns null with nothing selected', () => {
    expect(rightClickOrder(newWorld(), 0, [], { x: 12.5, y: 9.5 })).toBeNull()
  })

  it('has a message for every placement problem', () => {
    expect(PROBLEM_TEXT).toEqual({
      age: 'Needs a later age',
      cost: 'Not enough resources',
      blocked: "Can't build there",
      unit: 'Units are in the way',
      outside: 'Outside the map',
    })
  })

  it('trainProblem explains why a worker can\'t be queued', () => {
    const w = newWorld()
    expect(trainProblem(w, 0, 6, 'worker')).toBeNull()
    expect(trainProblem(w, 1, 6, 'worker')).toBe("Can't train here")
    expect(trainProblem({ ...w, players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...w.players[0]!.stock, food: 0 } }] }, 0, 6, 'worker')).toBe('Not enough resources')
    const full: World = { ...w, buildings: w.buildings.map((b) => ({ ...b, queue: Array.from({ length: 5 }, () => ({ kind: 'worker' as const, ticksLeft: 240 })) })) }
    expect(trainProblem(full, 0, 6, 'worker')).toBe('The queue is full')
  })

  it('trainProblem takes the unit kind and checks that the building trains it', () => {
    const w = newWorld()
    expect(trainProblem(w, 0, 6, 'spearman')).toBe("Can't train here")
    const barracks = { id: 90, owner: 0, kind: 'barracks' as const, x: 20, y: 20, progress: buildingStats('barracks').buildTicks, queue: [], hp: 1100 }
    const rich: World = { ...w, buildings: [...w.buildings, barracks], players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { food: 500, wood: 500, gold: 500, stone: 0 } }, w.players[1]!] }
    expect(trainProblem(rich, 0, 90, 'spearman')).toBeNull()
    expect(trainProblem(rich, 0, 90, 'swordsman')).toBe('Needs Kingdom age')
    const kingdom: World = { ...rich, players: rich.players.map((p, i) => (i === 0 ? { ...p, age: 1 } : p)) }
    expect(trainProblem(kingdom, 0, 90, 'swordsman')).toBeNull()
    expect(trainProblem(rich, 0, 90, 'worker')).toBe("Can't train here")
    expect(trainProblem(rich, 0, 90, 'archer')).toBe("Can't train here")
    const poor: World = { ...rich, players: [{ gatherPercent: 100, age: 1, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { food: 500, wood: 500, gold: 0, stone: 0 } }, w.players[1]!] }
    expect(trainProblem(poor, 0, 90, 'swordsman')).toBe('Not enough resources')
  })

  it('ageProblemText names the age', () => {
    expect(ageProblemText(1)).toBe('Needs Kingdom age')
    expect(ageProblemText(2)).toBe('Needs Empire age')
  })

  it('placementOrigin keeps the pointer inside the ghost, near its middle', () => {
    expect(placementOrigin('house', { x: 10.3, y: 10.7 })).toEqual({ x: 9, y: 10 })
    expect(placementOrigin('townCenter', { x: 10.3, y: 10.5 })).toEqual({ x: 9, y: 9 })
  })

  it("a hidden enemy can't be targeted", () => {
    const w = newWorld()
    const worker = w.units.find((u) => u.owner === 0)!
    const enemy = w.units.find((u) => u.owner === 1)!
    const at = { x: enemy.x, y: enemy.y }
    expect(rightClickOrder(w, 0, [worker.id], at)?.type).toBe('attack')
    expect(rightClickOrder(w, 0, [worker.id], at, createFog(w))).toEqual({ type: 'move', player: 0, unitIds: [worker.id], target: at })
  })

  it("a hidden enemy building can't be targeted either", () => {
    const w = newWorld()
    const worker = w.units.find((u) => u.owner === 0)!
    const town = w.buildings.find((b) => b.owner === 1)!
    const at = { x: town.x + 1.5, y: town.y + 1.5 }
    expect(rightClickOrder(w, 0, [worker.id], at, createFog(w))?.type).toBe('move')
  })

  it("you can't build in unexplored land", () => {
    const w = newWorld()
    const fog = createFog(w)
    expect(placementProblemText(w, 0, 'house', 55, 10, fog)).toBe("You can't build where you haven't explored.")
    expect(placementProblemText(w, 0, 'house', 55, 10)).not.toBe("You can't build where you haven't explored.")
  })

  it('the placement check never reveals a hidden enemy unit', () => {
    const w = newWorld()
    const fog = createFog(w)
    // An explored tile out of sight: explored by hand, as a unit that walked away would leave it.
    const x = 20, y = 20
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { fog.explored[(y + dy) * fog.width + x + dx] = 1; fog.visible[(y + dy) * fog.width + x + dx] = 0 }
    const enemy = w.units.find((u) => u.owner === 1)!
    const hidden: World = { ...w, units: w.units.map((u) => (u.id === enemy.id ? { ...u, x: x + 0.5, y: y + 0.5 } : u)) }
    expect(placementProblemText(hidden, 0, 'house', x, y, fog)).toBe(placementProblemText(w, 0, 'house', x, y, fog))
    expect(placementProblemText(hidden, 0, 'house', x, y)).toBe(PROBLEM_TEXT.unit)
  })
})
