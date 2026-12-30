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
import { findPath, findPathToRect, reachableFrom, type TileRect } from './pathfinding.ts'
import { Tile, type Terrain, type TilePoint } from './terrain.ts'
import { applyMove, statsOf, tileOf, type AttackTask, type Unit, type UnitClass, type UnitKind } from './units.ts'
import { towerStatsFor, unitStatsFor } from './upgrades.ts'
import { hostile } from './teams.ts'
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

/** What a strike needs to know about its attacker: its attack, upgrades included, and its bonuses by victim class. */
export type Attacker = { readonly attack: number; readonly bonus: Readonly<Partial<Record<string, number>>> }

/** Damage one strike by `attacker` does to `target`: attack plus any bonus against its class, minus its armor, at least 1. */
export function damage(attacker: Attacker, target: Defence): number {
  return Math.max(1, attacker.attack + (attacker.bonus[target.class] ?? 0) - target.armor)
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
type Index = { readonly units: ReadonlyMap<number, Unit>; readonly buildings: ReadonlyMap<number, Building>; readonly players: World['players'] }

/** The target as it stands now, or null if it is gone. */
function resolve(index: Index, target: Target): Resolved | null {
  if (target.kind === 'unit') {
    const u = index.units.get(target.id)
    if (!u) return null
    const stats = unitStatsFor(index.players[u.owner], u.kind)
    return { owner: u.owner, defence: { class: stats.class, armor: stats.armor }, x: u.x, y: u.y, rect: null }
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

/** True if a `attacker` unit can attack a target of this kind: healers attack nothing and siege rams only buildings. */
export function canAttack(attacker: UnitKind, target: 'unit' | 'building'): boolean {
  const stats = statsOf(attacker)
  if (stats.class === 'healer' || stats.class === 'caravan') return false
  return target === 'building' || stats.attacksUnits !== false
}

/**
 * The enemy nearest (x, y) within `sight`: a unit if any is in sight, else a
 * building. Ties go to the lower id. Null when there is none. With `units`
 * false, enemy units are passed over.
 */
export function nearestEnemy(world: World, owner: number, x: number, y: number, sight: number, units = true): Target | null {
  const unit = units ? nearestEnemyUnit(world, owner, x, y, sight) : null
  if (unit) return { kind: 'unit', id: unit.id }
  let best: Target | null = null
  let bestD = sight * sight
  for (const b of world.buildings) {
    if (!hostile(world, owner, b.owner)) continue
    const d = distanceSqToRect(footprint(b), x, y)
    if (d < bestD || (d === bestD && best === null)) {
      best = { kind: 'building', id: b.id }
      bestD = d
    }
  }
  return best
}

/** The enemy unit nearest (x, y) within `reach`, ties to the lower id; null when there is none. */
function nearestEnemyUnit(world: World, owner: number, x: number, y: number, reach: number): Unit | null {
  let best: Unit | null = null
  let bestD = reach * reach
  for (const v of world.units) {
    if (!hostile(world, owner, v.owner)) continue
    const d = (v.x - x) ** 2 + (v.y - y) ** 2
    // `units` is sorted by id, so a strict `<` keeps the lower id on a tie.
    if (d < bestD || (d === bestD && best === null)) {
      best = v
      bestD = d
    }
  }
  return best
}

/** A fresh attack task on `target`, carrying an attack-move's goal if there is one; `auto` when the unit chose the target itself. */
function attackTask(target: Target, goal?: TilePoint, auto = false): AttackTask {
  const task: AttackTask = { type: 'attack', target, chaseTile: null, repathIn: 0 }
  const aimed = auto ? { ...task, auto } : task
  return goal ? { ...aimed, goal } : aimed
}

/**
 * For a ranged unit that can't walk to its target (across water, say): a path
 * to the reachable tile nearest the unit from which the target is in range,
 * or null if there is none.
 */
function pathToFiringSpot(terrain: Terrain, from: TilePoint, target: Resolved, range: number): TilePoint[] | null {
  const reach = reachableFrom(terrain, from)
  const r = Math.ceil(range)
  const limit = range * range
  let best: TilePoint | null = null
  let bestD = Infinity
  for (let y = Math.max(0, Math.floor(target.y) - r - 1); y <= Math.min(terrain.height - 1, Math.floor(target.y) + r + 1); y++) {
    for (let x = Math.max(0, Math.floor(target.x) - r - 1); x <= Math.min(terrain.width - 1, Math.floor(target.x) + r + 1); x++) {
      if (!reach[y * terrain.width + x] || distanceSqTo(target, x + 0.5, y + 0.5) > limit) continue
      const d = (x - from.x) ** 2 + (y - from.y) ** 2
      // Rows and columns are scanned in increasing order, so a strict `<` keeps the tie-break.
      if (d < bestD) {
        best = { x, y }
        bestD = d
      }
    }
  }
  return best ? findPath(terrain, from, best) : null
}

/**
 * For a healer on attack-move: walk to within healing range of the nearest
 * friend in sight who is hurt or fighting, and wait there; with none, go on
 * to the goal. It keeps its attack-move task, so the group order still holds.
 */
function escort(world: World, u: Unit, goal: TilePoint, range: number, sight: number): Unit {
  let friend: Unit | null = null
  let bestD = sight * sight
  for (const v of world.units) {
    if (v.owner !== u.owner || v.id === u.id || statsOf(v.kind).class === 'healer') continue
    if (v.task.type !== 'attack' && v.hp >= statsOf(v.kind).hp) continue
    const d = (v.x - u.x) ** 2 + (v.y - u.y) ** 2
    if (d < bestD) {
      friend = v
      bestD = d
    }
  }
  // Within range less a tile, so a friend who steps back a little stays in reach.
  const near = Math.max(1, range - 1)
  if (friend) return bestD <= near * near ? { ...u, path: [] } : { ...u, path: findPath(world.terrain, tileOf(u), tileOf(friend)) ?? [] }
  const at = tileOf(u)
  if (u.path.length > 0 || (at.x === goal.x && at.y === goal.y)) return u
  return { ...u, path: findPath(world.terrain, at, goal) ?? [] }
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
  if (!target || !hostile(world, command.player, target.owner)) return world
  const ids = new Set(command.unitIds)
  const walkers: number[] = []
  let changed = false
  const units = world.units.map((u) => {
    if (!ids.has(u.id) || u.owner !== command.player) return u
    // A unit that can't hit this target walks to it instead, so the order still does something visible.
    if (!canAttack(u.kind, command.target.kind)) {
      walkers.push(u.id)
      return u
    }
    changed = true
    return { ...u, path: [], task: attackTask(command.target) }
  })
  const attacked = changed ? { ...world, units } : world
  if (walkers.length === 0) return attacked
  return {
    ...attacked,
    units: applyMove(attacked.units, attacked.terrain, { type: 'move', player: command.player, unitIds: walkers, target: { x: target.x, y: target.y } }),
  }
}

/** Lookup tables for `world`. */
function indexOf(world: World): Index {
  return { units: new Map(world.units.map((u) => [u.id, u])), buildings: new Map(world.buildings.map((b) => [b.id, b])), players: world.players }
}

/** Damage queued this tick, landing all at once at the end of it. */
type Hits = { units: Map<number, number>; buildings: Map<number, number>; shots: Shot[] }

/**
 * One tick for `u`: count down its cooldown, drop a vanished target, let an
 * idle soldier (now and then) or an attack-mover (every tick) pick one, let a
 * unit hitting a building (now and then) turn on an enemy unit in sight, then
 * strike if ready and in range, or walk toward the target if not in range.
 */
function fight(world: World, index: Index, unit: Unit, hits: Hits): Unit {
  const ready = (unit.cooldown ?? 0) === 0
  let u = ready ? unit : { ...unit, cooldown: unit.cooldown! - 1 }
  let task = u.task
  if (task.type === 'attack' && !resolve(index, task.target)) return afterAttack(world, u, task)
  const stats = unitStatsFor(world.players[u.owner], u.kind)
  const hitsUnits = stats.attacksUnits !== false
  const now = (world.tick + u.id) % SCAN_EVERY === 0
  // Healers count their cooldown down in `advanceHealing`.
  if (stats.class === 'healer') return task.type === 'attackMove' && now ? escort(world, unit, task.goal, stats.range, stats.sight) : unit
  // A caravan never strikes; it only walks where it is sent.
  if (stats.class === 'caravan') return unit
  if (task.type === 'attackMove' || (task.type === 'idle' && u.kind !== 'worker' && now)) {
    const found = nearestEnemy(world, u.owner, u.x, u.y, stats.sight, hitsUnits)
    if (found) {
      task = attackTask(found, task.type === 'attackMove' ? task.goal : undefined, true)
      u = { ...u, path: [] } // drop an attack-move's path so the chase plans one to the target
    }
  } else if (task.type === 'attack' && task.auto && task.target.kind === 'building' && now && hitsUnits) {
    // A building can wait; enemy units nearby can't. A target the player chose is kept.
    const foe = nearestEnemyUnit(world, u.owner, u.x, u.y, stats.sight)
    if (foe) {
      task = attackTask({ kind: 'unit', id: foe.id }, task.goal, true)
      u = { ...u, path: [] }
    }
  }
  if (task.type !== 'attack') return u

  const target = resolve(index, task.target)!
  if (distanceSqTo(target, u.x, u.y) <= stats.range * stats.range) {
    if (!ready) return { ...u, path: [], task }
    const pool = task.target.kind === 'unit' ? hits.units : hits.buildings
    pool.set(task.target.id, (pool.get(task.target.id) ?? 0) + damage(stats, target.defence))
    if (stats.range > MELEE_REACH) hits.shots.push({ from: { x: u.x, y: u.y }, to: { x: target.x, y: target.y } })
    return { ...u, path: [], task, cooldown: stats.attackTicks - 1 }
  }

  const chaseTile = target.rect ? null : { x: Math.floor(target.x), y: Math.floor(target.y) }
  const moved = chaseTile !== null && (task.chaseTile === null || chaseTile.x !== task.chaseTile.x || chaseTile.y !== task.chaseTile.y)
  if (u.path.length > 0 && !(moved && task.repathIn <= 0)) {
    return { ...u, task: { ...task, repathIn: Math.max(0, task.repathIn - 1) } }
  }
  const at = tileOf(u)
  let path = target.rect ? findPathToRect(world.terrain, at, target.rect) : findPath(world.terrain, at, chaseTile!)
  if ((!path || path.length === 0) && stats.range > MELEE_REACH) path = pathToFiringSpot(world.terrain, at, target, stats.range)
  // No way there (or already as close as walking gets, yet out of reach): give up rather than wait forever.
  if (!path || path.length === 0) return afterAttack(world, u, task)
  return { ...u, path, task: { ...task, chaseTile, repathIn: REPATH_EVERY } }
}

/** True for a finished building that shoots (a tower). */
function shoots(b: Building): boolean {
  return buildingStats(b.kind).attack !== undefined && isComplete(b)
}

/** One tick for a finished tower: strike the nearest enemy unit in range when ready. Towers never aim at buildings. */
function guard(world: World, b: Building, hits: Hits): Building {
  const stats = towerStatsFor(world.players[b.owner])
  const cooldown = b.cooldown ?? 0
  if (cooldown > 0) return { ...b, cooldown: cooldown - 1 }
  const rect = footprint(b)
  const x = rect.x + rect.w / 2
  const y = rect.y + rect.h / 2
  const victim = nearestEnemyUnit(world, b.owner, x, y, stats.range ?? 0)
  if (!victim) return b
  const victimStats = unitStatsFor(world.players[victim.owner], victim.kind)
  const hit = damage({ attack: stats.attack ?? 0, bonus: {} }, { class: victimStats.class, armor: victimStats.armor })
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
  const busy = world.units.some((u) => u.task.type === 'attack' || u.task.type === 'attackMove' || (u.kind !== 'worker' && u.task.type === 'idle') || (u.cooldown ?? 0) > 0)
    || world.buildings.some(shoots)
  if (!busy) return world.shots.length === 0 ? world : { ...world, shots: [] }

  const index = indexOf(world)
  const hits: Hits = { units: new Map(), buildings: new Map(), shots: [] }
  const fought = world.units.map((u) => fight(world, index, u, hits))
  const guarded = world.buildings.map((b) => (shoots(b) ? guard(world, b, hits) : b))

  // Losses per owner this tick; most ticks have none, so the players array is copied only when one happens.
  let lost: { units: number[]; buildings: number[] } | null = null
  const loss = (owner: number, kind: 'units' | 'buildings') => {
    lost ??= { units: world.players.map(() => 0), buildings: world.players.map(() => 0) }
    lost[kind][owner] = (lost[kind][owner] ?? 0) + 1
  }
  const units = hits.units.size === 0 ? fought : fought.flatMap((u) => {
    const hp = u.hp - (hits.units.get(u.id) ?? 0)
    if (hp > 0) return [hp === u.hp ? u : { ...u, hp }]
    loss(u.owner, 'units')
    return []
  })
  if (hits.buildings.size === 0) return { ...world, players: withLosses(world, lost), units, buildings: guarded, shots: hits.shots }

  let tiles: Uint8Array | null = null
  const buildings = guarded.flatMap((b) => {
    const hp = b.hp - (hits.buildings.get(b.id) ?? 0)
    if (hp > 0) return [hp === b.hp ? b : { ...b, hp }]
    loss(b.owner, 'buildings')
    tiles ??= world.terrain.tiles.slice() // copied once, and only on a tick a building falls
    const r = footprint(b)
    for (let y = r.y; y < r.y + r.h; y++) tiles.fill(Tile.Grass, y * world.mapWidth + r.x, y * world.mapWidth + r.x + r.w)
    return []
  })
  const terrain = tiles ? { ...world.terrain, tiles } : world.terrain
  return { ...world, players: withLosses(world, lost), units, buildings, terrain, shots: hits.shots }
}

/** The players with this tick's losses added; the same array when there were none. */
function withLosses(world: World, lost: { units: number[]; buildings: number[] } | null): World['players'] {
  if (!lost) return world.players
  return world.players.map((p, i) => {
    const units = lost.units[i] ?? 0
    const buildings = lost.buildings[i] ?? 0
    return units === 0 && buildings === 0 ? p : { ...p, lostUnits: p.lostUnits + units, lostBuildings: p.lostBuildings + buildings }
  })
}
