/**
 * Orders: what a right-click means, given what is selected and what is under
 * the pointer, and the words shown when a building can't be placed.
 *
 * Pure functions of the world, so they are tested without a browser.
 */
import { buildingStats, footprint, isComplete, QUEUE_LIMIT, type Building, type BuildingKind, type PlacementProblem } from '../sim/buildings.ts'
import type { Command } from '../sim/commands.ts'
import { canAfford, resourceOfTile } from '../sim/economy.ts'
import type { Target } from '../sim/combat.ts'
import { statsOf, type UnitKind } from '../sim/units.ts'
import { unitAt } from './selection.ts'
import type { TilePoint } from '../sim/terrain.ts'
import type { World } from '../sim/world.ts'

/** The message shown for each reason a building can't be placed. */
export const PROBLEM_TEXT: Readonly<Record<PlacementProblem, string>> = {
  age: 'Needs a later age',
  cost: 'Not enough resources',
  blocked: "Can't build there",
  unit: 'Units are in the way',
  outside: 'Outside the map',
}

/** The building covering the tile under `point`, whoever owns it. */
function buildingUnder(buildings: readonly Building[], point: TilePoint): Building | undefined {
  const x = Math.floor(point.x)
  const y = Math.floor(point.y)
  return buildings.find((b) => {
    const r = footprint(b)
    return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h
  })
}

/**
 * The order a right-click at `point` (in tiles) gives the listed units, or
 * `null` if none of them is `player`'s. On an enemy unit or building, all of
 * them attack it, workers included. Otherwise, with workers among them, the workers
 * gather from a resource or a finished farm, build an unfinished building of
 * the player's, or take their loads to a finished drop-off. Anything else is a
 * move for all of the player's listed units.
 */
export function rightClickOrder(world: World, player: number, unitIds: readonly number[], point: TilePoint): Command | null {
  const ids = new Set(unitIds)
  const mine = world.units.filter((u) => ids.has(u.id) && u.owner === player)
  if (mine.length === 0) return null
  const enemy = enemyAt(world, player, point)
  if (enemy) return { type: 'attack', player, unitIds: mine.map((u) => u.id), target: enemy }
  const workers = mine.filter((u) => u.kind === 'worker')
  const tile = { x: Math.floor(point.x), y: Math.floor(point.y) }
  const action = workerOrderAt(world, player, workers, tile)
  const workerIds = workers.map((u) => u.id)
  if (action === 'gather') return { type: 'gather', player, workerIds, x: tile.x, y: tile.y }
  if (action === 'construct') return { type: 'construct', player, buildingId: buildingUnder(world.buildings, tile)!.id, workerIds }
  return { type: 'move', player, unitIds: mine.map((u) => u.id), target: { x: point.x, y: point.y } }
}

/** The enemy unit under `point`, else the enemy building covering it, else null. */
function enemyAt(world: World, player: number, point: TilePoint): Target | null {
  for (let owner = 0; owner < world.players.length; owner++) {
    if (owner === player) continue
    const id = unitAt(world.units, owner, point)
    if (id !== null) return { kind: 'unit', id }
  }
  const b = buildingUnder(world.buildings, point)
  return b && b.owner !== player ? { kind: 'building', id: b.id } : null
}

/** What the selected workers would do at `tile`, or null if it is just a move. */
function workerOrderAt(world: World, player: number, workers: World['units'], tile: TilePoint): 'gather' | 'construct' | null {
  if (workers.length === 0 || tile.x < 0 || tile.y < 0 || tile.x >= world.mapWidth || tile.y >= world.mapHeight) return null
  const b = buildingUnder(world.buildings, tile)
  if (!b) return resourceOfTile(world.terrain.tiles[tile.y * world.mapWidth + tile.x]!) ? 'gather' : null
  if (b.owner !== player) return null
  if (!isComplete(b)) return 'construct'
  if (b.kind === 'farm' && (b.food ?? 0) > 0) return 'gather'
  const accepts = buildingStats(b.kind).dropOff
  return workers.some((u) => u.carrying && accepts.includes(u.carrying.kind)) ? 'construct' : null
}

/**
 * Why `player` can't queue a `kind` unit at building `buildingId` now, as a
 * message, or `null` if they can. The simulation makes the same checks and
 * ignores the order; this lets the interface say why.
 */
export function trainProblem(world: World, player: number, buildingId: number, kind: UnitKind): string | null {
  const b = world.buildings.find((x) => x.id === buildingId)
  if (!b || b.owner !== player || !isComplete(b) || !buildingStats(b.kind).trains.includes(kind)) return "Can't train here"
  if (b.queue.length >= QUEUE_LIMIT) return 'The queue is full'
  const stock = world.players[player]?.stock
  return stock && canAfford(stock, statsOf(kind).cost) ? null : PROBLEM_TEXT.cost
}

/** The top-left tile for a `kind` building centred as nearly as possible on `point` (in tiles), as the placement ghost follows the mouse. */
export function placementOrigin(kind: BuildingKind, point: TilePoint): TilePoint {
  const half = buildingStats(kind).size / 2
  return { x: Math.round(point.x - half), y: Math.round(point.y - half) }
}
