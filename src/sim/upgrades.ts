/**
 * Upgrades: a player's finished research raises their units' and towers'
 * stats and their gathering speed. Everything in the simulation that reads
 * those stats reads them here, so an upgrade reaches units already alive as
 * well as ones trained later. Hit points are never raised.
 */
import { buildingStats, type BuildingStats } from './buildings.ts'
import type { ResourceKind } from './economy.ts'
import { researchStats, type Effect } from './research.ts'
import { statsOf, type UnitKind, type UnitStats } from './units.ts'
import type { PlayerState } from './world.ts'

/** The stats upgrades may raise. */
type Raised = { attack: number; armor: number; range: number; carry: number }

// Results per research list: the simulation asks for every unit every tick, and a player's list only changes when a research finishes.
const unitCache = new WeakMap<readonly string[], Map<UnitKind, UnitStats>>()
const towerCache = new WeakMap<readonly string[], BuildingStats>()

/** Every effect of the player's finished research. */
function effectsOf(player: PlayerState | undefined): Effect[] {
  return (player?.researched ?? []).flatMap((id) => researchStats(id).effects)
}

/** `base` with each effect's `add` applied to the stat it names, where `applies` says the effect is for this unit or building. */
function raise<T extends Partial<Raised>>(base: T, effects: readonly Effect[], applies: (e: Effect) => boolean): T {
  const out: Record<string, unknown> = { ...base }
  for (const e of effects) {
    if (e.stat === 'gatherPercent' || !applies(e)) continue
    out[e.stat] = ((out[e.stat] as number | undefined) ?? 0) + e.add
  }
  return out as T
}

/** The stats of a `kind` unit owned by `player`, with the player's upgrades applied. */
export function unitStatsFor(player: PlayerState | undefined, kind: UnitKind): UnitStats {
  if (!player || player.researched.length === 0) return statsOf(kind)
  let perKind = unitCache.get(player.researched)
  if (!perKind) unitCache.set(player.researched, (perKind = new Map()))
  let stats = perKind.get(kind)
  if (!stats) {
    const base = statsOf(kind)
    stats = raise(base, effectsOf(player), (e) => e.kind === kind || e.class === base.class)
    perKind.set(kind, stats)
  }
  return stats
}

/** The stats of a tower owned by `player`, with the player's upgrades applied. */
export function towerStatsFor(player: PlayerState | undefined): BuildingStats {
  if (!player || player.researched.length === 0) return buildingStats('tower')
  let stats = towerCache.get(player.researched)
  if (!stats) towerCache.set(player.researched, (stats = raise(buildingStats('tower'), effectsOf(player), (e) => e.building === 'tower')))
  return stats
}

/** How much faster, in percent, `player` gathers `resource`; 0 without upgrades. */
export function gatherPercentBonus(player: PlayerState | undefined, resource: ResourceKind): number {
  let sum = 0
  for (const e of effectsOf(player)) if (e.stat === 'gatherPercent' && e.resource === resource) sum += e.add
  return sum
}
