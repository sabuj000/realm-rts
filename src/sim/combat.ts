/**
 * Combat: damage, attack orders, chasing, striking and death.
 *
 * Every tick, each attacker decides from the same start-of-tick state whether
 * it strikes, and all strikes land together before the dead are removed. So
 * two units that kill each other both die, and no unit wins a fight just by
 * having the lower id. Ranges compare squared distances, which keeps the
 * arithmetic exact and identical in every browser.
 */
import { buildingStats, distanceSqToRect, footprint, isComplete, type Building } from './buildings.ts'
import type { AttackCommand } from './commands.ts'
import { findPath, findPathToRect, type TileRect } from './pathfinding.ts'
import { Tile, type TilePoint } from './terrain.ts'
import { statsOf, tileOf, type AttackTask, type Unit, type UnitClass, type UnitKind } from './units.ts'
import type { World } from './world.ts'

/** What an attack is aimed at. */
export type Target = { readonly kind: 'unit' | 'building'; readonly id: number }

/** A ranged strike, from attacker to target centre, in tiles; drawn for one frame. */
export type Shot = { readonly from: TilePoint; readonly to: TilePoint }

/** Idle soldiers look for enemies every this many ticks, staggered by id, instead of every tick. */
const SCAN_EVERY = 10
/** A chased unit that moved causes a new path at most this often. */
const REPATH_EVERY = 10
/** Attacks reaching further than this many tiles are ranged and leave a shot to draw. */
const MELEE_REACH = 2

/** What a strike needs to know about its victim. */
type Defence = { readonly class: UnitClass | 'building'; readonly armor: number }

/** Damage one strike by `attacker` does to `target`: attack plus any bonus against its class, minus its armor, at least 1. */
export function damage(attacker: UnitKind | 'tower', target: Defence): number {
  if (attacker === 'tower') return Math.max(1, (buildingStats('tower').attack ?? 0) - target.armor)
  const stats = statsOf(attacker)
  return Math.max(1, stats.attack + (stats.bonus[target.class] ?? 0) - target.armor)
}

/** A target as seen this tick: whose it is, how it defends, and where it is. */
type Resolved = {
  readonly owner: number
  readonly defence: Defence
  /** Centre in tiles. */
  readonly x: number
  readonly y: number
  /** The footprint of a building target; null for a unit. */
  readonly rect: TileRect | null
}

/** Lookup tables for one tick. */
type Index = { readonly units: ReadonlyMap<number, Unit>; readonly buildings: ReadonlyMap<number, Building> }

/** The target as it stands now, or null if it is gone. */
function resolve(index: Index, target: Target): Resolved | null {
  if (target.kind === 'unit') {
    const u = index.units.get(target.id)
    if (!u) return null
    return { owner: u.owner, defence: { class: statsOf(u.kind).class, armor: statsOf(u.kind).armor }, x: u.x, y: u.y, rect: null }
  }
  const b = index.buildings.get(target.id)
  if (!b) return null
  const rect = footprint(b)
  return { owner: b.owner, defence: { class: 'building', armor: buildingStats(b.kind).armor }, x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, rect }
}

/** Squared distance from (x, y) to `t`: to its centre for a unit, to its nearest edge for a building. */
function distanceSqTo(t: Resolved, x: number, y: number): number {
  return t.rect ? distanceSqToRect(t.rect, x, y) : (t.x - x) ** 2 + (t.y - y) ** 2
}

/**
 * The enemy nearest (x, y) within `sight`: a unit if any is in sight, else a
 * building. Ties go to the lower id. Null when there is none.
 */
export function nearestEnemy(world: World, owner: number, x: number, y: number, sight: number): Target | null {
  const unit = nearestEnemyUnit(world.units, owner, x, y, sight)
  if (unit) return { kind: 'unit', id: unit.id }
  let best: Target | null = null
  let bestD = sight * sight
  for (const b of world.buildings) {
    if (b.owner === owner) continue
    const d = distanceSqToRect(footprint(b), x, y)
    if (d < bestD || (d === bestD && best === null)) {
      best = { kind: 'building', id: b.id }
      bestD = d
    }
  }
  return best
}

/** The enemy unit nearest (x, y) within `reach`, ties to the lower id; null when there is none. */
function nearestEnemyUnit(units: readonly Unit[], owner: number, x: number, y: number, reach: number): Unit | null {
  let best: Unit | null = null
  let bestD = reach * reach
  for (const v of units) {
    if (v.owner === owner) continue
    const d = (v.x - x) ** 2 + (v.y - y) ** 2
    // `units` is sorted by id, so a strict `<` keeps the lower id on a tie.
    if (d < bestD || (d === bestD && best === null)) {
      best = v
      bestD = d
    }
  }
  return best
}

/** A fresh attack task on `target`, keeping the cooldown of an attack already under way so re-ordering can't strike faster. */
function attackTask(u: Unit, target: Target, goal?: TilePoint): AttackTask {
  const cooldown = u.task.type === 'attack' ? u.task.cooldown : 0
  const task: AttackTask = { type: 'attack', target, cooldown, chaseTile: null, repathIn: 0 }
  return goal ? { ...task, goal } : task
}

/** What `u` does when its attack ends: walk on to an attack-move's goal, or else stand idle. */
function afterAttack(world: World, u: Unit, task: AttackTask): Unit {
  if (!task.goal) return { ...u, path: [], task: { type: 'idle' } }
  return { ...u, path: findPath(world.terrain, tileOf(u), task.goal) ?? [], task: { type: 'attackMove', goal: task.goal } }
}

/** Applies an attack order: the player's listed units attack an enemy unit or building that still exists. */
export function applyAttack(world: World, command: AttackCommand): World {
  const index = indexOf(world)
  const target = resolve(index, command.target)
  if (!target || target.owner === command.player) return world
  const ids = new Set(command.unitIds)
  let changed = false
  const units = world.units.map((u) => {
    if (!ids.has(u.id) || u.owner !== command.player) return u
    changed = true
    return { ...u, path: [], task: attackTask(u, command.target) }
  })
  return changed ? { ...world, units } : world
}

/** Lookup tables for `world`. */
function indexOf(world: World): Index {
  return { units: new Map(world.units.map((u) => [u.id, u])), buildings: new Map(world.buildings.map((b) => [b.id, b])) }
}

/** Damage queued this tick, landing all at once at the end of it. */
type Hits = { units: Map<number, number>; buildings: Map<number, number>; shots: Shot[] }

/**
 * One tick for `u`: drop a vanished target, let an idle soldier (now and then)
 * or an attack-mover (every tick) pick one, then strike if in range or walk
 * toward the target if not.
 */
function fight(world: World, index: Index, u: Unit, hits: Hits): Unit {
  const task0 = u.task
  if (task0.type === 'attack' && !resolve(index, task0.target)) return afterAttack(world, u, task0)
  let task = task0
  let walker = u
  const scans = task.type === 'attackMove' || (task.type === 'idle' && u.kind !== 'worker' && (world.tick + u.id) % SCAN_EVERY === 0)
  if (scans) {
    const found = nearestEnemy(world, u.owner, u.x, u.y, statsOf(u.kind).sight)
    if (found) {
      task = attackTask(u, found, task.type === 'attackMove' ? task.goal : undefined)
      walker = { ...u, path: [] } // drop an attack-move's path so the chase plans one to the target
    }
  }
  if (task.type !== 'attack') return u
  u = walker

  const target = resolve(index, task.target)!
  const stats = statsOf(u.kind)
  if (distanceSqTo(target, u.x, u.y) <= stats.range * stats.range) {
    let cooldown = task.cooldown
    if (cooldown === 0) {
      const key = task.target.id
      const pool = task.target.kind === 'unit' ? hits.units : hits.buildings
      pool.set(key, (pool.get(key) ?? 0) + damage(u.kind, target.defence))
      if (stats.range > MELEE_REACH) hits.shots.push({ from: { x: u.x, y: u.y }, to: { x: target.x, y: target.y } })
      cooldown = stats.attackTicks
    }
    return { ...u, path: [], task: { ...task, cooldown: Math.max(0, cooldown - 1) } }
  }

  const cooldown = Math.max(0, task.cooldown - 1)
  const chaseTile = target.rect ? null : { x: Math.floor(target.x), y: Math.floor(target.y) }
  const moved = chaseTile !== null && (task.chaseTile === null || chaseTile.x !== task.chaseTile.x || chaseTile.y !== task.chaseTile.y)
  if (u.path.length > 0 && !(moved && task.repathIn <= 0)) {
    return { ...u, task: { ...task, cooldown, repathIn: Math.max(0, task.repathIn - 1) } }
  }
  const at = tileOf(u)
  const path = target.rect ? findPathToRect(world.terrain, at, target.rect) : findPath(world.terrain, at, chaseTile!)
  // No way there (or already as close as walking gets, yet out of reach): give up rather than wait forever.
  if (!path || path.length === 0) return afterAttack(world, u, task)
  return { ...u, path, task: { ...task, cooldown, chaseTile, repathIn: REPATH_EVERY } }
}

/** True for a finished building that shoots (a tower). */
function shoots(b: Building): boolean {
  return buildingStats(b.kind).attack !== undefined && isComplete(b)
}

/** One tick for a finished tower: strike the nearest enemy unit in range when ready. Towers never aim at buildings. */
function guard(world: World, b: Building, hits: Hits): Building {
  const stats = buildingStats(b.kind)
  const cooldown = b.cooldown ?? 0
  if (cooldown > 0) return { ...b, cooldown: cooldown - 1 }
  const rect = footprint(b)
  const x = rect.x + rect.w / 2
  const y = rect.y + rect.h / 2
  const victim = nearestEnemyUnit(world.units, b.owner, x, y, stats.range ?? 0)
  if (!victim) return b
  const hit = damage('tower', { class: statsOf(victim.kind).class, armor: statsOf(victim.kind).armor })
  hits.units.set(victim.id, (hits.units.get(victim.id) ?? 0) + hit)
  hits.shots.push({ from: { x, y }, to: { x: victim.x, y: victim.y } })
  return { ...b, cooldown: (stats.attackTicks ?? 1) - 1 }
}

/**
 * One tick of combat: every unit fights (see `fight`) and every finished
 * tower guards (see `guard`), then all damage lands together, then dead units
 * and destroyed buildings are removed. A destroyed building's tiles turn back
 * to grass and its training queue is lost.
 */
export function advanceCombat(world: World): World {
  const busy = world.units.some((u) => u.task.type === 'attack' || u.task.type === 'attackMove' || (u.kind !== 'worker' && u.task.type === 'idle'))
    || world.buildings.some(shoots)
  if (!busy) return world.shots.length === 0 ? world : { ...world, shots: [] }

  const index = indexOf(world)
  const hits: Hits = { units: new Map(), buildings: new Map(), shots: [] }
  const fought = world.units.map((u) => fight(world, index, u, hits))
  const guarded = world.buildings.map((b) => (shoots(b) ? guard(world, b, hits) : b))

  const units = hits.units.size === 0 ? fought : fought.flatMap((u) => {
    const hp = u.hp - (hits.units.get(u.id) ?? 0)
    return hp > 0 ? [hp === u.hp ? u : { ...u, hp }] : []
  })
  if (hits.buildings.size === 0) return { ...world, units, buildings: guarded, shots: hits.shots }

  let tiles: Uint8Array | null = null
  const buildings = guarded.flatMap((b) => {
    const hp = b.hp - (hits.buildings.get(b.id) ?? 0)
    if (hp > 0) return [hp === b.hp ? b : { ...b, hp }]
    tiles ??= world.terrain.tiles.slice() // copied once, and only on a tick a building falls
    const r = footprint(b)
    for (let y = r.y; y < r.y + r.h; y++) tiles.fill(Tile.Grass, y * world.mapWidth + r.x, y * world.mapWidth + r.x + r.w)
    return []
  })
  const terrain = tiles ? { ...world.terrain, tiles } : world.terrain
  return { ...world, units, buildings, terrain, shots: hits.shots }
}
