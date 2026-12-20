/**
 * Units: the starting units, how move orders become paths, and how units walk.
 *
 * Positions are in tiles (the centre of tile (3, 4) is (3.5, 4.5)); speeds are
 * in tiles per tick. Units walk from tile centre to tile centre along the path
 * found by A*, and may overlap while walking; each gets its own tile to stop on.
 */
import unitStats from '../data/units.json' with { type: 'json' }
import type { MoveCommand } from './commands.ts'
import { findPath, nearestWalkable } from './pathfinding.ts'
import { canStep, NEIGHBOURS, PLAYER_START, type Terrain, type TilePoint } from './terrain.ts'

/** Unit types. Milestone 2 has one placeholder type. */
export type UnitKind = keyof typeof unitStats

/** One unit on the map. */
export type Unit = {
  readonly id: number
  /** Player number; 0 is the human player. */
  readonly owner: number
  readonly kind: UnitKind
  /** Centre position in tiles. */
  readonly x: number
  readonly y: number
  /** Tiles still to walk through, in order; empty when standing still. */
  readonly path: readonly TilePoint[]
}

/** Stats for a unit type, from `src/data/units.json`. */
export function statsOf(kind: UnitKind): { speed: number; radius: number } {
  return unitStats[kind]
}

/** Below this distance a unit counts as having arrived; guards against rounding. */
const ARRIVE_EPSILON = 1e-9

/** The five workers the player starts with, side by side on the start row. */
export function startingUnits(): Unit[] {
  return [-2, -1, 0, 1, 2].map((offset, i) => ({
    id: i + 1,
    owner: 0,
    kind: 'worker' as const,
    x: PLAYER_START.x + offset + 0.5,
    y: PLAYER_START.y + 0.5,
    path: [],
  }))
}

/**
 * Picks `count` different walkable tiles for a group ordered to `center`: the
 * reachable tile nearest to `center` first, then the tiles fewest walking
 * steps from it. Counting walking steps, not straight-line distance, keeps a
 * group on the same side of a lake or forest. Returns fewer tiles only if
 * fewer are reachable.
 */
export function formationTiles(terrain: Terrain, center: TilePoint, count: number, from: TilePoint): TilePoint[] {
  const first = nearestWalkable(terrain, center, from)
  if (!first || count <= 0) return []
  const seen = new Uint8Array(terrain.width * terrain.height)
  seen[first.y * terrain.width + first.x] = 1
  const result: TilePoint[] = [first]
  // Breadth-first search outward from `first`, stopping as soon as there are enough tiles.
  for (let head = 0; head < result.length && result.length < count; head++) {
    const p = result[head]!
    for (const [dx, dy] of NEIGHBOURS) {
      if (result.length === count) break
      if (!canStep(terrain, p.x, p.y, dx, dy)) continue
      const i = (p.y + dy) * terrain.width + (p.x + dx)
      if (seen[i]) continue
      seen[i] = 1
      result.push({ x: p.x + dx, y: p.y + dy })
    }
  }
  return result
}

/** The tile a unit is standing on. */
function tileOf(unit: Unit): TilePoint {
  return { x: Math.floor(unit.x), y: Math.floor(unit.y) }
}

/** Applies a move order: each of the player's listed units gets a path to its own tile near the target. */
export function applyMove(units: readonly Unit[], terrain: Terrain, command: MoveCommand): readonly Unit[] {
  const ids = new Set(command.unitIds)
  const movers = units.filter((u) => ids.has(u.id) && u.owner === command.player) // `units` is sorted by id
  if (movers.length === 0) return units

  // Snap to a tile and keep it on the map; formationTiles then moves it off any obstacle.
  const center = {
    x: Math.min(terrain.width - 1, Math.max(0, Math.floor(command.target.x))),
    y: Math.min(terrain.height - 1, Math.max(0, Math.floor(command.target.y))),
  }
  // Every grass tile is reachable from every other (see terrain generation), so any mover's tile works as the origin.
  const targets = formationTiles(terrain, center, movers.length, tileOf(movers[0]!))
  const paths = new Map(movers.map((u, i) => {
    const target = targets[i]
    return [u.id, target ? (findPath(terrain, tileOf(u), target) ?? []) : []] as const
  }))
  return units.map((u) => (paths.has(u.id) ? { ...u, path: paths.get(u.id)! } : u))
}

/** Moves every walking unit one tick along its path. */
export function moveUnits(units: readonly Unit[]): readonly Unit[] {
  return units.map((u) => {
    const next = u.path[0]
    if (!next) return u
    const tx = next.x + 0.5
    const ty = next.y + 0.5
    const distance = Math.hypot(tx - u.x, ty - u.y)
    const speed = statsOf(u.kind).speed
    // Close enough to reach this tick: land exactly on the centre so positions don't drift.
    if (distance <= speed + ARRIVE_EPSILON) return { ...u, x: tx, y: ty, path: u.path.slice(1) }
    return { ...u, x: u.x + ((tx - u.x) / distance) * speed, y: u.y + ((ty - u.y) / distance) * speed }
  })
}
