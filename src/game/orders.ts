/**
 * Orders: what a right-click means, given what is selected and what is under
 * the pointer, and the words shown when a building can't be placed.
 *
 * Pure functions of the world, so they are tested without a browser.
 */
import { buildingStats, footprint, isComplete, placementProblem, QUEUE_LIMIT, type Building, type BuildingKind, type PlacementProblem } from '../sim/buildings.ts'
import type { Command } from '../sim/commands.ts'
import { canAfford, resourceOfTile } from '../sim/economy.ts'
import type { Target } from '../sim/combat.ts'
import { AGE_NAMES, researchProblem, researchStats, type Age, type ResearchId, type ResearchProblem } from '../sim/research.ts'
import { statsOf, type UnitKind } from '../sim/units.ts'
import { unitAt } from './selection.ts'
import { canSee, hasExplored, knownUnits, type Fog } from './fog.ts'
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

/** The message for something locked until `age`, e.g. "Needs Kingdom age". */
export function ageProblemText(age: Age): string {
  return `Needs ${AGE_NAMES[age]} age`
}

/** The message shown for each reason a research can't start, apart from its age (see `ageProblemText`). */
const RESEARCH_PROBLEM_TEXT: Readonly<Record<Exclude<ResearchProblem, 'age'>, string>> = {
  building: "Can't research here",
  done: 'Already researched',
  queued: 'Already in progress',
  full: 'The queue is full',
  cost: PROBLEM_TEXT.cost,
}

/** Why `player` can't start research `id` at building `buildingId`, as a message, or null if it can. */
export function researchProblemText(world: World, player: number, buildingId: number, id: ResearchId): string | null {
  const problem = researchProblem(world, player, buildingId, id)
  if (problem === null) return null
  if (problem !== 'age') return RESEARCH_PROBLEM_TEXT[problem]
  // An age advance the player is already past is reported as an age problem; to the player it is done.
  const needs = researchStats(id).age
  return (world.players[player]?.age ?? 0) >= needs ? RESEARCH_PROBLEM_TEXT.done : ageProblemText(needs)
}

/** Placing a building on a tile the player hasn't explored. */
export const UNEXPLORED_TEXT = "You can't build where you haven't explored."

/**
 * Why `player` can't place a `kind` building at (x, y), as a message, or null
 * if it can. A locked building names the age it needs. With `fog`, every tile
 * it covers must have been explored, and units hidden by it don't count, so the
 * check never gives away an enemy; the simulation still refuses such a spot.
 */
export function placementProblemText(world: World, player: number, kind: BuildingKind, x: number, y: number, fog?: Fog): string | null {
  if (fog) {
    const size = buildingStats(kind).size
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) if (!hasExplored(fog, x + dx, y + dy)) return UNEXPLORED_TEXT
  }
  const problem = placementProblem(fog ? knownUnits(fog, world) : world, player, kind, x, y)
  if (problem === null) return null
  return problem === 'age' ? ageProblemText(buildingStats(kind).age) : PROBLEM_TEXT[problem]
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
 * move for all of the player's listed units. With `fog`, an enemy unit counts
 * only on a tile seen now, and an enemy building only on an explored tile.
 */
export function rightClickOrder(world: World, player: number, unitIds: readonly number[], point: TilePoint, fog?: Fog): Command | null {
  const ids = new Set(unitIds)
  const mine = world.units.filter((u) => ids.has(u.id) && u.owner === player)
  if (mine.length === 0) return null
  const enemy = enemyAt(world, player, point, fog)
  if (enemy) return { type: 'attack', player, unitIds: mine.map((u) => u.id), target: enemy }
  const workers = mine.filter((u) => u.kind === 'worker')
  const tile = { x: Math.floor(point.x), y: Math.floor(point.y) }
  const action = workerOrderAt(world, player, workers, tile)
  const workerIds = workers.map((u) => u.id)
  if (action === 'gather') return { type: 'gather', player, workerIds, x: tile.x, y: tile.y }
  if (action === 'construct') return { type: 'construct', player, buildingId: buildingUnder(world.buildings, tile)!.id, workerIds }
  return { type: 'move', player, unitIds: mine.map((u) => u.id), target: { x: point.x, y: point.y } }
}

/** The enemy unit under `point`, else the enemy building covering it, else null; hidden ones don't count when `fog` is given. */
function enemyAt(world: World, player: number, point: TilePoint, fog?: Fog): Target | null {
  for (let owner = 0; owner < world.players.length; owner++) {
    if (owner === player) continue
    const id = unitAt(world.units, owner, point)
    const unit = id === null ? undefined : world.units.find((u) => u.id === id)
    if (unit && (!fog || canSee(fog, unit.x, unit.y))) return { kind: 'unit', id: unit.id }
  }
  const b = buildingUnder(world.buildings, point)
  if (fog && !hasExplored(fog, point.x, point.y)) return null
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
  const needs = statsOf(kind).age
  if ((world.players[player]?.age ?? 0) < needs) return ageProblemText(needs)
  if (b.queue.length >= QUEUE_LIMIT) return 'The queue is full'
  const stock = world.players[player]?.stock
  return stock && canAfford(stock, statsOf(kind).cost) ? null : PROBLEM_TEXT.cost
}

/** The top-left tile for a `kind` building centred as nearly as possible on `point` (in tiles), as the placement ghost follows the mouse. */
export function placementOrigin(kind: BuildingKind, point: TilePoint): TilePoint {
  const half = buildingStats(kind).size / 2
  return { x: Math.round(point.x - half), y: Math.round(point.y - half) }
}
