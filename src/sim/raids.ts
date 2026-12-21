/**
 * Raids: a fixed schedule of attacks from the enemy camp.
 *
 * This is not an opponent that thinks. While the camp stands, a raid leaves it
 * on a fixed tick, a little larger each time, and attack-moves on the
 * player's town center. Milestone 5 replaces this with a real opponent.
 */
import raidData from '../data/raids.json' with { type: 'json' }
import { footprint, spawnTile, type Building } from './buildings.ts'
import { applyMove, statsOf, type Unit, type UnitKind } from './units.ts'
import type { World } from './world.ts'

/** How many of each kind a raid brings: `floor(base + perRaid × k)`. */
const mix = raidData.mix as unknown as Readonly<Partial<Record<UnitKind, readonly [number, number]>>>

/** The player raids are aimed at, and the player who sends them. */
const DEFENDER = 0
const RAIDER = 1

/**
 * The units in raid `k` (counting from 0). When the total passes the cap,
 * units come off the end of the mix order first: cavalry, then archers,
 * then spearmen. Kinds with none are left out.
 */
export function raidSize(k: number): Partial<Record<UnitKind, number>> {
  const counts = (Object.keys(mix) as UnitKind[]).map((kind) => {
    const [base, perRaid] = mix[kind]!
    return [kind, Math.floor(base + perRaid * k)] as [UnitKind, number]
  })
  let excess = counts.reduce((sum, [, n]) => sum + n, 0) - raidData.maxUnits
  for (let i = counts.length - 1; i >= 0 && excess > 0; i--) {
    const cut = Math.min(excess, counts[i]![1])
    counts[i]![1] -= cut
    excess -= cut
  }
  return Object.fromEntries(counts.filter(([, n]) => n > 0))
}

/** The enemy camp raids come from, if it still stands. */
function campOf(world: World): Building | undefined {
  return world.buildings.find((b) => b.kind === 'raiderCamp' && b.owner === RAIDER)
}

/** The tick of the next raid, counting this one if a raid is due now; null once the camp is gone. */
export function nextRaidTick(world: World): number | null {
  if (!campOf(world)) return null
  if (world.tick <= raidData.firstTick) return raidData.firstTick
  const k = Math.ceil((world.tick - raidData.firstTick) / raidData.interval)
  return raidData.firstTick + k * raidData.interval
}

/** Squared distance between the centres of two buildings. */
function gapSq(a: Building, b: Building): number {
  const ra = footprint(a)
  const rb = footprint(b)
  return (2 * ra.x + ra.w - 2 * rb.x - rb.w) ** 2 + (2 * ra.y + ra.h - 2 * rb.y - rb.h) ** 2
}

/** What a raid marches on: the defender's town center, else their building nearest the camp (lower id on a tie). */
function raidTarget(world: World, camp: Building): Building | undefined {
  const theirs = world.buildings.filter((b) => b.owner === DEFENDER)
  const tc = theirs.find((b) => b.kind === 'townCenter')
  if (tc) return tc
  let best: Building | undefined
  for (const b of theirs) if (!best || gapSq(b, camp) < gapSq(best, camp)) best = b
  return best
}

/**
 * On a raid tick, while the camp stands, spawns the raid beside the camp and
 * sends it to attack-move on the target building's centre. Raiders that find
 * no free tile beside the camp are left out of that raid.
 */
export function advanceRaids(world: World): World {
  if (nextRaidTick(world) !== world.tick) return world
  const camp = campOf(world)!
  const k = (world.tick - raidData.firstTick) / raidData.interval
  let units: readonly Unit[] = world.units
  let nextId = world.nextId
  const spawned: number[] = []
  for (const [kind, count] of Object.entries(raidSize(k)) as [UnitKind, number][]) {
    for (let i = 0; i < count; i++) {
      const tile = spawnTile(world.terrain, units, camp)
      if (!tile) continue
      const unit: Unit = {
        id: nextId++, owner: RAIDER, kind, x: tile.x + 0.5, y: tile.y + 0.5, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp,
      }
      units = [...units, unit] // new ids are the largest, so appending keeps units sorted
      spawned.push(unit.id)
    }
  }
  const target = raidTarget(world, camp)
  if (target && spawned.length > 0) {
    const r = footprint(target)
    units = applyMove(units, world.terrain, { type: 'attackMove', player: RAIDER, unitIds: spawned, target: { x: r.x + r.w / 2, y: r.y + r.h / 2 } })
  }
  return { ...world, units, nextId }
}
