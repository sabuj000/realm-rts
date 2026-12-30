/**
 * Units: the starting units, how move orders become paths, and how units walk.
 *
 * Positions are in tiles (the centre of tile (3, 4) is (3.5, 4.5)); speeds are
 * in tiles per tick. Units walk from tile centre to tile centre along the path
 * found by A*, and may overlap while walking; each gets its own tile to stop on.
 */
import unitStats from '../data/units.json' with { type: 'json' }
import type { AttackMoveCommand, MoveCommand } from './commands.ts'
import type { Target } from './combat.ts'
import type { Cost, ResourceKind } from './economy.ts'
import type { Age } from './research.ts'
import { findPath, nearestWalkable } from './pathfinding.ts'
import { canStep, isWalkable, NEIGHBOURS, PLAYER_START, type Terrain, type TilePoint } from './terrain.ts'

/** Unit types. */
export type UnitKind = keyof typeof unitStats

/** What a unit counts as when damage bonuses are worked out; every building counts as `building`. */
export type UnitClass = 'worker' | 'infantry' | 'archer' | 'cavalry' | 'healer' | 'siege' | 'caravan'

/** Stats for a unit type, from `src/data/units.json`. Distances are in tiles, times in ticks. */
export type UnitStats = {
  readonly class: UnitClass
  /** The age a player must have reached to train it. */
  readonly age: Age
  readonly cost: Cost
  readonly trainTicks: number
  readonly hp: number
  /** Damage per strike before bonus and armor. */
  readonly attack: number
  /** Taken off every strike this unit receives. */
  readonly armor: number
  /** How far it strikes, centre to centre (or to a building's edge). */
  readonly range: number
  /** Tiles per tick. */
  readonly speed: number
  readonly radius: number
  /** How far it notices enemies on its own. */
  readonly sight: number
  /** Ticks between strikes. */
  readonly attackTicks: number
  /** Extra damage against each class it counters. */
  readonly bonus: Readonly<Partial<Record<UnitClass | 'building', number>>>
  /** Workers only: how much one load holds, and ticks per unit gathered. */
  readonly carry?: number
  readonly gatherTicks?: number
  /** Healers only: hit points restored per heal, once every `attackTicks`. */
  readonly heal?: number
  /** False for units that may only attack buildings (siege rams); absent means true. */
  readonly attacksUnits?: boolean
}

/**
 * A worker's gathering cycle: walk to the target, work beside it until the
 * load is full, carry the load to a drop-off, and walk back.
 */
export type GatherTask = {
  readonly type: 'gather'
  readonly kind: ResourceKind
  /** True when the target is a farm, so a worker only moves on to other farms. */
  readonly fromFarm: boolean
  /** The resource tile, or a tile of the farm. */
  readonly target: TilePoint
  readonly phase: 'toResource' | 'working' | 'toDropOff'
  /** Hundredths of a tick of work done toward the next unit of resource (upgrades add more per tick). */
  readonly timer: number
}

/** Chasing and striking one target until it is gone. */
export type AttackTask = {
  readonly type: 'attack'
  readonly target: Target
  /** The target unit's tile when the current path was planned; null for a building or before the first plan. */
  readonly chaseTile: TilePoint | null
  /** Ticks until a moved target may cause a new path, so a chase doesn't search every tick. */
  readonly repathIn: number
  /** Where an attack-move was heading; the unit walks on there once the target is gone. */
  readonly goal?: TilePoint
  /** True when the unit picked the target itself; only then may it trade a building for an enemy unit. */
  readonly auto?: boolean
}

/**
 * What a unit is doing. `move` lasts until it arrives; `build` until its
 * building is finished; `deliver` until its load is dropped off; `attack`
 * until its target is gone; `attackMove` until it arrives, stopping to fight
 * any enemy it sees on the way.
 */
export type Task =
  | { readonly type: 'idle' }
  | { readonly type: 'move' }
  | { readonly type: 'attackMove'; readonly goal: TilePoint }
  | { readonly type: 'build'; readonly buildingId: number }
  | GatherTask
  | { readonly type: 'deliver'; readonly buildingId: number }
  | AttackTask

/** Resources a worker is carrying back to a drop-off. */
export type Load = { readonly kind: ResourceKind; readonly amount: number }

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
  readonly task: Task
  readonly carrying: Load | null
  /** Hit points left; the unit dies at 0. */
  readonly hp: number
  /**
   * Ticks until the unit may strike again; absent or 0 when ready. Kept on the
   * unit, not its task, so changing orders can't make it strike sooner.
   */
  readonly cooldown?: number
}

/** Stats for a unit type, from `src/data/units.json`. */
export function statsOf(kind: UnitKind): UnitStats {
  return unitStats[kind] as UnitStats
}

/** Below this distance a unit counts as having arrived; guards against rounding. */
const ARRIVE_EPSILON = 1e-9

/** Workers each side starts with. */
const STARTING_WORKERS = 5
/** The enemy's first worker id: after the player's workers and the two town centers (ids 6 and 7). */
const ENEMY_FIRST_ID = STARTING_WORKERS + 3

/**
 * The workers each side starts with, side by side on its start row: the
 * player's five (ids 1–5) and, when the map has an enemy corner at `enemy`,
 * player 1's five (ids 8–12).
 */
export function startingUnits(enemy: TilePoint | null): Unit[] {
  const row = (owner: number, firstId: number, start: TilePoint): Unit[] =>
    [-2, -1, 0, 1, 2].map((offset, i) => ({
      id: firstId + i,
      owner,
      kind: 'worker' as const,
      x: start.x + offset + 0.5,
      y: start.y + 0.5,
      path: [],
      task: { type: 'idle' as const },
      carrying: null,
      hp: statsOf('worker').hp,
    }))
  return [...row(0, 1, PLAYER_START), ...(enemy ? row(1, ENEMY_FIRST_ID, enemy) : [])]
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
export function tileOf(unit: Unit): TilePoint {
  return { x: Math.floor(unit.x), y: Math.floor(unit.y) }
}

/**
 * Applies a move or attack-move order: each of the player's listed units gets
 * a path to its own tile near the target. In an attack-move, soldiers remember
 * that tile as their goal; workers just move.
 */
export function applyMove(units: readonly Unit[], terrain: Terrain, command: MoveCommand | AttackMoveCommand): readonly Unit[] {
  const ids = new Set(command.unitIds)
  const movers = units.filter((u) => ids.has(u.id) && u.owner === command.player) // `units` is sorted by id
  if (movers.length === 0) return units

  // Snap to a tile and keep it on the map; formationTiles then moves it off any obstacle.
  const center = {
    x: Math.min(terrain.width - 1, Math.max(0, Math.floor(command.target.x))),
    y: Math.min(terrain.height - 1, Math.max(0, Math.floor(command.target.y))),
  }
  // Terrain generation makes all grass one region, but buildings can wall some of it off; movers
  // cut off from the first one find no path and stay where they are.
  const targets = formationTiles(terrain, center, movers.length, tileOf(movers[0]!))
  const orders = new Map(movers.map((u, i) => {
    const target = targets[i]
    const path = target ? (findPath(terrain, tileOf(u), target) ?? []) : []
    const task: Task = command.type === 'attackMove' && u.kind !== 'worker'
      ? { type: 'attackMove', goal: path[path.length - 1] ?? tileOf(u) }
      : { type: 'move' }
    return [u.id, { path, task }] as const
  }))
  return units.map((u) => {
    const order = orders.get(u.id)
    return order ? { ...u, path: order.path, task: order.task } : u
  })
}

/**
 * True if a unit can no longer take the next step of its path, because a
 * building now covers that tile or a corner it would cut.
 */
function nextStepBlocked(terrain: Terrain, u: Unit, next: TilePoint): boolean {
  if (!isWalkable(terrain, next.x, next.y)) return true
  const at = tileOf(u)
  // Partway to `next` a unit may already stand on it; otherwise it is on the tile before it.
  return (at.x !== next.x || at.y !== next.y) && !canStep(terrain, at.x, at.y, next.x - at.x, next.y - at.y)
}

/** A new path to the reachable tile nearest the end of the old one; empty if there is none. */
function replan(terrain: Terrain, u: Unit): readonly TilePoint[] {
  const from = tileOf(u)
  const oldEnd = u.path[u.path.length - 1]!
  // Usually the end is still open and reachable; the whole-map nearestWalkable scan is only for when it isn't.
  const direct = findPath(terrain, from, oldEnd)
  if (direct) return direct
  const end = nearestWalkable(terrain, oldEnd, from)
  return end ? (findPath(terrain, from, end) ?? []) : []
}

/** True for tasks that end when the walk ends. */
function arriving(task: Task): boolean {
  return task.type === 'move' || task.type === 'attackMove'
}

/**
 * Moves every walking unit one tick along its path, first finding a new path
 * for any whose way is now blocked. A unit that arrives from a move or attack-move goes idle.
 */
export function moveUnits(units: readonly Unit[], terrain: Terrain): readonly Unit[] {
  return units.map((walker) => {
    let u = walker
    if (u.path[0] && nextStepBlocked(terrain, u, u.path[0])) u = { ...u, path: replan(terrain, u) }
    const next = u.path[0]
    if (!next) return arriving(u.task) ? { ...u, task: { type: 'idle' } } : u
    const tx = next.x + 0.5
    const ty = next.y + 0.5
    const distance = Math.hypot(tx - u.x, ty - u.y)
    const speed = statsOf(u.kind).speed
    // Close enough to reach this tick: land exactly on the centre so positions don't drift.
    if (distance <= speed + ARRIVE_EPSILON) {
      const path = u.path.slice(1)
      return { ...u, x: tx, y: ty, path, task: path.length === 0 && arriving(u.task) ? { type: 'idle' } : u.task }
    }
    return { ...u, x: u.x + ((tx - u.x) / distance) * speed, y: u.y + ((ty - u.y) / distance) * speed }
  })
}
