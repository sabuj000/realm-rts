/**
 * The computer opponent's plan, from `src/data/ai.json`: how many workers it
 * wants, how it shares them between resources, what it builds and in which
 * order, and which soldiers make up its army. Difficulty-dependent numbers
 * live in `src/data/difficulty.json` instead.
 */
import data from '../../data/ai.json' with { type: 'json' }
import type { BuildingKind } from '../buildings.ts'
import type { ResourceKind } from '../economy.ts'
import type { UnitKind } from '../units.ts'

/** The opponent's plan. */
export type AiSettings = {
  /** Workers it trains before it stops. */
  readonly workerTarget: number
  /** Percentage of its workers it wants on each resource; in this order ties are broken. */
  readonly gatherShares: Readonly<Record<ResourceKind, number>>
  /** Buildings in the order it builds them; a kind listed twice means two of them. */
  readonly buildOrder: readonly BuildingKind[]
  /** Soldier kinds it trains in turn when it isn't countering. */
  readonly army: readonly UnitKind[]
  /** It makes its decisions once every this many ticks. */
  readonly decideEvery: number
  /** Enemy units this many tiles from one of its buildings make it defend. */
  readonly defendRadius: number
  /** How far, in tiles, it looks for a place to build. */
  readonly siteSearchRadius: number
}

/** The opponent's plan, as loaded from the data file. */
export const AI: AiSettings = data as unknown as AiSettings
