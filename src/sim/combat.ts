/**
 * Combat: damage, attack orders, chasing, striking and death.
 *
 * Every tick, each attacker decides from the same start-of-tick state whether
 * it strikes, and all strikes land together before the dead are removed. So
 * two units that kill each other both die, and no unit wins a fight just by
 * having the lower id. Ranges compare squared distances, which keeps the
 * arithmetic exact and identical in every browser.
 */
import { buildingStats, distanceSqToRect, footprint, type Building } from './buildings.ts'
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
  const limit = sight * sight
  let best: Target | null = null
  let bestD = limit
  for (const v of world.units) {
    if (v.owner === owner) continue
    const d = (v.x - x) ** 2 + (v.y - y) ** 2
    // `units` is sorted by id, so a strict `<` keeps the lower id on a tie.
    if (d < bestD || (d === bestD && best === null)) {
      best = { kind: 'unit', id: v.id }
      bestD = d
    }
  }
  if (best) return best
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

/** A fresh attack task on `target`, keeping the cooldown of an attack already under way so re-ordering can't strike faster. */
function attackTask(u: Unit, target: Target): AttackTask {
  const cooldown = u.task.type === 'attack' ? u.task.cooldown : 0
  return { type: 'attack', target, cooldown, chaseTile: null, repathIn: 0 }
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
 * One tick for `u`: drop a vanished target, let an idle soldier pick one,
 * then strike if in range or walk toward the target if not.
 */
function fight(world: World, index: Index, u: Unit, hits: Hits): Unit {
  let task = u.task
  if (task.type === 'attack' && !resolve(index, task.target)) task = { type: 'idle' }
  if (task.type === 'idle' && u.kind !== 'worker' && (world.tick + u.id) % SCAN_EVERY === 0) {
    const found = nearestEnemy(world, u.owner, u.x, u.y, statsOf(u.kind).sight)
    if (found) task = attackTask(u, found)
  }
  if (task.type !== 'attack') return task === u.task ? u : { ...u, path: [], task }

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
  if (!path || path.length === 0) return { ...u, path: [], task: { type: 'idle' } }
  return { ...u, path, task: { ...task, cooldown, chaseTile, repathIn: REPATH_EVERY } }
}

/**
 * One tick of combat: every unit fights (see `fight`), then all damage lands
 * together, then dead units and destroyed buildings are removed. A destroyed
 * building's tiles turn back to grass and its training queue is lost.
 */
export function advanceCombat(world: World): World {
  const busy = world.units.some((u) => u.task.type === 'attack' || (u.kind !== 'worker' && u.task.type === 'idle'))
  if (!busy) return world.shots.length === 0 ? world : { ...world, shots: [] }

  const index = indexOf(world)
  const hits: Hits = { units: new Map(), buildings: new Map(), shots: [] }
  const fought = world.units.map((u) => fight(world, index, u, hits))

  const units = hits.units.size === 0 ? fought : fought.flatMap((u) => {
    const hp = u.hp - (hits.units.get(u.id) ?? 0)
    return hp > 0 ? [hp === u.hp ? u : { ...u, hp }] : []
  })
  if (hits.buildings.size === 0) return { ...world, units, shots: hits.shots }

  let tiles: Uint8Array | null = null
  const buildings = world.buildings.flatMap((b) => {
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
