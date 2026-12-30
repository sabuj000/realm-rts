/**
 * Healing: each tick, a ready healer restores hit points to the most hurt of
 * its owner's other units within its range, then waits `attackTicks` before
 * healing again. Healers never attack.
 */
import { statsOf, type Unit } from './units.ts'
import type { World } from './world.ts'

/** The friend of `healer` in range with the lowest hp ÷ max hp, ties to the lower id; null if none is hurt. */
function patientOf(units: readonly Unit[], healer: Unit, range: number): Unit | null {
  let best: Unit | null = null
  let bestShare = 1
  const reach = range * range
  for (const u of units) {
    if (u.owner !== healer.owner || u.id === healer.id) continue
    const max = statsOf(u.kind).hp
    if (u.hp >= max || (u.x - healer.x) ** 2 + (u.y - healer.y) ** 2 > reach) continue
    const share = u.hp / max
    // `units` is sorted by id, so a strict `<` keeps the lower id on a tie.
    if (share < bestShare) {
      best = u
      bestShare = share
    }
  }
  return best
}

/** One tick of healing for every healer. Returns the same world when there are no healers. */
export function advanceHealing(world: World): World {
  if (!world.units.some((u) => statsOf(u.kind).class === 'healer')) return world
  const healed = new Map<number, number>()
  const cooled = new Map<number, number>()
  for (const h of world.units) {
    const stats = statsOf(h.kind)
    if (stats.class !== 'healer') continue
    if ((h.cooldown ?? 0) > 0) {
      cooled.set(h.id, h.cooldown! - 1)
      continue
    }
    const patient = patientOf(world.units, h, stats.range)
    if (!patient) continue
    // Two healers on one patient both count, capped at max hp below.
    healed.set(patient.id, (healed.get(patient.id) ?? 0) + (stats.heal ?? 0))
    cooled.set(h.id, stats.attackTicks - 1)
  }
  if (healed.size === 0 && cooled.size === 0) return world
  const units = world.units.map((u) => {
    const add = healed.get(u.id)
    const cooldown = cooled.get(u.id)
    if (add === undefined && cooldown === undefined) return u
    let next = u
    if (add !== undefined) next = { ...next, hp: Math.min(statsOf(u.kind).hp, u.hp + add) }
    if (cooldown !== undefined) next = { ...next, cooldown }
    return next
  })
  return { ...world, units }
}
