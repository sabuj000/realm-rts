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
import { targetBuilding } from './ai/military.ts'

/** How many of each kind a raid brings: `floor(base + perRaid × k)`. */
const mix = raidData.mix as unknown as Readonly<Partial<Record<UnitKind, readonly [number, number]>>>

/** The player raids are aimed at, and the player who sends them. */
const DEFENDER = 0
const RAIDER = 1

/**
 * The units in raid `k` (counting from 0), at `banditPercent` strength. Each
 * kind's count is scaled down to a whole number, but a raid always brings at
 * least one unit of the first kind. When the total passes the cap, units come
 * off the end of the mix order first: cavalry, then archers, then spearmen.
 * Kinds with none are left out.
 */
export function raidSize(k: number, banditPercent = 100): Partial<Record<UnitKind, number>> {
  const counts = (Object.keys(mix) as UnitKind[]).map((kind) => {
    const [base, perRaid] = mix[kind]!
    return [kind, Math.floor((Math.floor(base + perRaid * k) * banditPercent) / 100)] as [UnitKind, number]
  })
  if (counts.every(([, n]) => n === 0)) counts[0]![1] = 1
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
  const { firstTick, interval } = world.raids
  if (world.tick <= firstTick) return firstTick
  return firstTick + Math.ceil((world.tick - firstTick) / interval) * interval
}

/**
 * How many raids have left: those due before this tick. A raid due on this
 * tick has not left yet, because the step that spawns it runs on this tick
 * and the mission is checked after the step moves on to the next one.
 */
export function raidsSent(world: World): number {
  const { firstTick, interval } = world.raids
  return world.tick <= firstTick ? 0 : Math.floor((world.tick - firstTick - 1) / interval) + 1
}

/**
 * On a raid tick, while the camp stands, spawns the raid beside the camp and
 * sends it to attack-move on the target building's centre. Raiders that find
 * no free tile beside the camp are left out of that raid.
 */
export function advanceRaids(world: World): World {
  if (nextRaidTick(world) !== world.tick) return world
  const camp = campOf(world)!
  const k = (world.tick - world.raids.firstTick) / world.raids.interval
  let units: readonly Unit[] = world.units
  let nextId = world.nextId
  const spawned: number[] = []
  for (const [kind, count] of Object.entries(raidSize(k, world.raids.banditPercent)) as [UnitKind, number][]) {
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
  const r0 = footprint(camp)
  const target = targetBuilding(world, RAIDER, DEFENDER, { x: r0.x + r0.w / 2, y: r0.y + r0.h / 2 })
  if (target && spawned.length > 0) {
    const r = footprint(target)
    units = applyMove(units, world.terrain, { type: 'attackMove', player: RAIDER, unitIds: spawned, target: { x: r.x + r.w / 2, y: r.y + r.h / 2 } })
  }
  return { ...world, units, nextId }
}
