/**
 * The computer opponent's army: it trains soldiers (answering the player's
 * army on harder difficulties), defends its base, sends attack waves that
 * grow each time, and on Hard pulls badly hurt soldiers back home.
 *
 * Like the economy, it only reads the world and returns ordinary commands.
 */
import { buildingStats, distanceSqToRect, footprint, isComplete, population, populationCap, type Building } from '../buildings.ts'
import type { Command } from '../commands.ts'
import { settingsOf } from '../difficulty.ts'
import { canAfford, spend, type Stock } from '../economy.ts'
import type { Rng } from '../rng.ts'
import type { TilePoint } from '../terrain.ts'
import { statsOf, type Unit, type UnitClass, type UnitKind } from '../units.ts'
import type { Opponent, World } from '../world.ts'
import { savingFor } from './economy.ts'
import { AI } from './settings.ts'

/** The soldier that answers each class, and the order ties between classes are broken in. */
const COUNTER: ReadonlyArray<readonly [UnitClass, UnitKind]> = [
  ['infantry', 'archer'],
  ['archer', 'cavalry'],
  ['cavalry', 'spearman'],
]

/** Soldiers this far (in tiles) or nearer to their town center are home and never retreat. */
const HOME_RADIUS = 8

/** The centre of a building, in tiles. */
function centreOf(b: Building): TilePoint {
  const r = footprint(b)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

const isSoldier = (u: Unit): boolean => statsOf(u.kind).class !== 'worker'

/**
 * What an attack marches on: the defender's town center, else the defender's
 * building whose centre is nearest `from` (lower id on a tie), else nothing.
 */
export function targetBuilding(world: World, attacker: number, defender: number, from: TilePoint): Building | undefined {
  void attacker // part of the signature so callers say who attacks; targeting doesn't depend on it yet
  const theirs = world.buildings.filter((b) => b.owner === defender)
  const tc = theirs.find((b) => b.kind === 'townCenter')
  if (tc) return tc
  let best: Building | undefined
  let bestD = Infinity
  for (const b of theirs) {
    const c = centreOf(b)
    const d = (c.x - from.x) ** 2 + (c.y - from.y) ** 2
    if (d < bestD) {
      best = b
      bestD = d
    }
  }
  return best
}

/**
 * The soldier that answers `enemy`'s most numerous soldier class (infantry →
 * archer, archer → cavalry, cavalry → spearman; ties in that class order), or
 * null when `enemy` has no soldiers.
 */
export function counterFor(world: World, enemy: number): UnitKind | null {
  const count = new Map<UnitClass, number>()
  for (const u of world.units) if (u.owner === enemy) count.set(statsOf(u.kind).class, (count.get(statsOf(u.kind).class) ?? 0) + 1)
  let pick: UnitKind | null = null
  let most = 0
  for (const [cls, answer] of COUNTER) {
    if ((count.get(cls) ?? 0) > most) {
      most = count.get(cls)!
      pick = answer
    }
  }
  return pick
}

/** The unit of `owner` nearest `from` (lower id on a tie), or undefined. */
function nearestUnit(units: readonly Unit[], owner: number, from: TilePoint): Unit | undefined {
  let best: Unit | undefined
  let bestD = Infinity
  for (const u of units) {
    if (u.owner !== owner) continue
    const d = (u.x - from.x) ** 2 + (u.y - from.y) ** 2
    if (d < bestD) {
      best = u
      bestD = d
    }
  }
  return best
}

/** Queues one soldier at each of the AI's idle military buildings it can pay for, counter or army cycle. */
function trainCommands(world: World, opponent: Opponent, own: readonly Building[], soldiers: readonly Unit[], rng: Rng): Command[] {
  const player = opponent.player
  const commands: Command[] = []
  // Soldiers are paid only from what the economy isn't saving for its next step.
  const saving = savingFor(world, opponent)
  const stock = world.players[player]!.stock
  let budget: Stock = {
    food: Math.max(0, stock.food - (saving.food ?? 0)),
    wood: Math.max(0, stock.wood - (saving.wood ?? 0)),
    stone: Math.max(0, stock.stone - (saving.stone ?? 0)),
    gold: Math.max(0, stock.gold - (saving.gold ?? 0)),
  }
  let room = populationCap(world, player) - population(world, player)
  let cycle = soldiers.length + own.reduce((n, b) => n + b.queue.filter((q) => !('research' in q) && statsOf(q.kind).class !== 'worker').length, 0)
  const { counterPercent } = settingsOf(opponent.difficulty)
  const age = world.players[player]!.age
  // A building that trains a kind its army lacks goes first, so a new unit (a ram, say) isn't priced out by the older buildings every time.
  const have = new Set<UnitKind>(soldiers.map((u) => u.kind))
  for (const b of own) for (const q of b.queue) if (!('research' in q)) have.add(q.kind)
  const lacks = (b: Building) => buildingStats(b.kind).trains.some((k) => !have.has(k) && statsOf(k).age <= age && statsOf(k).class !== 'worker')
  const ordered = [...own.filter(lacks), ...own.filter((b) => !lacks(b))]
  for (const b of ordered) {
    // Kinds above its age would be refused, so they are left out of both the counter and the cycle.
    const trains = buildingStats(b.kind).trains.filter((k) => statsOf(k).class !== 'worker' && statsOf(k).age <= age)
    if (trains.length === 0 || !isComplete(b) || b.queue.length > 0 || room <= 0) continue
    // Always draw, so the generator advances the same way whatever the roll decides.
    const counters = rng.next() * 100 < counterPercent
    const counter = counters ? counterFor(world, 0) : null
    let kind: UnitKind | undefined = counter && trains.includes(counter) ? counter : undefined
    for (let i = 0; !kind && i < AI.army.length; i++) {
      const k = AI.army[(cycle + i) % AI.army.length]!
      if (trains.includes(k)) kind = k
    }
    if (!kind || !canAfford(budget, statsOf(kind).cost)) continue
    commands.push({ type: 'train', player, buildingId: b.id, kind })
    budget = spend(budget, statsOf(kind).cost)
    room--
    cycle++
  }
  return commands
}

/**
 * One military decision for `opponent`, in this order: train, retreat (when
 * the difficulty retreats), defend, then send a wave once it is due and big
 * enough. Returns the opponent with its wave count and next attack time.
 */
export function militaryCommands(world: World, opponent: Opponent, rng: Rng): { opponent: Opponent; commands: Command[] } {
  const player = opponent.player
  const settings = settingsOf(opponent.difficulty)
  const own = world.buildings.filter((b) => b.owner === player)
  const tc = own.find((b) => b.kind === 'townCenter')
  const soldiers = world.units.filter((u) => u.owner === player && isSoldier(u))
  const commands = trainCommands(world, opponent, own, soldiers, rng)
  const busy = new Set<number>()

  if (settings.retreatPercent !== null && tc) {
    const home = centreOf(tc)
    const r = footprint(tc)
    const fleeing = soldiers.filter(
      (u) => u.task.type === 'attack' && u.hp * 100 <= statsOf(u.kind).hp * settings.retreatPercent! && (u.x - home.x) ** 2 + (u.y - home.y) ** 2 > HOME_RADIUS ** 2,
    )
    if (fleeing.length > 0) {
      // Just below the town center: it is beside the building and the pathfinder will find a way round.
      commands.push({ type: 'move', player, unitIds: fleeing.map((u) => u.id), target: { x: r.x + r.w / 2, y: r.y + r.h + 0.5 } })
      for (const u of fleeing) busy.add(u.id)
    }
  }

  // On Hard, soldiers too hurt to fight stay home: there is no healing, so sending them out again would only bring them back.
  const fit = (u: Unit): boolean => settings.retreatPercent === null || u.hp * 100 > statsOf(u.kind).hp * settings.retreatPercent
  const idle = soldiers.filter((u) => u.task.type === 'idle' && !busy.has(u.id) && fit(u))
  const reach = AI.defendRadius * AI.defendRadius
  const intruders = world.units.filter((u) => u.owner === 0 && own.some((b) => distanceSqToRect(footprint(b), u.x, u.y) <= reach))
  if (intruders.length > 0) {
    // The base comes first: while it is under attack, no wave leaves.
    const from = tc ? centreOf(tc) : { x: idle[0]?.x ?? 0, y: idle[0]?.y ?? 0 }
    const foe = nearestUnit(intruders, 0, from)!
    if (idle.length > 0) commands.push({ type: 'attackMove', player, unitIds: idle.map((u) => u.id), target: { x: foe.x, y: foe.y } })
    return { opponent, commands }
  }

  const [base, perWave] = settings.waveSize
  const size = base + perWave * opponent.wave
  const ready = soldiers.filter((u) => !busy.has(u.id) && fit(u) && (u.task.type === 'idle' || u.task.type === 'attackMove'))
  if (world.tick < opponent.nextAttackTick || ready.length < size) return { opponent, commands }
  const from = tc ? centreOf(tc) : { x: ready[0]!.x, y: ready[0]!.y }
  const building = targetBuilding(world, player, 0, from)
  const unit = building ? undefined : nearestUnit(world.units, 0, from)
  const target = building ? centreOf(building) : unit ? { x: unit.x, y: unit.y } : null
  if (!target) return { opponent, commands }
  // Exactly the wave's size, nearest the target first; the rest stay home, so a later first attack is not a bigger one.
  const wave = ready
    .map((u) => ({ u, d: (u.x - target.x) ** 2 + (u.y - target.y) ** 2 }))
    .sort((a, b) => a.d - b.d || a.u.id - b.u.id)
    .slice(0, size)
    .map(({ u }) => u.id)
  commands.push({ type: 'attackMove', player, unitIds: wave, target })
  return { opponent: { ...opponent, wave: opponent.wave + 1, nextAttackTick: world.tick + settings.waveInterval }, commands }
}
