/**
 * Rewards for a finished level: the record a game is judged on, the stars
 * it earns, and the medal for its difficulty.
 *
 * A game becomes a `GameRecord` once its mission is settled. Star bonuses
 * (in each level's JSON) and achievements are both `Check`s against that
 * record, so one function, `meets`, judges them all. Nothing here touches
 * the simulation's state.
 */
import { usedCheats } from '../sim/cheats.ts'
import type { BuildingKind } from '../sim/buildings.ts'
import type { Difficulty } from '../sim/difficulty.ts'
import { RESOURCE_KINDS } from '../sim/economy.ts'
import type { Check, Level } from '../sim/level.ts'
import type { World } from '../sim/world.ts'

export type { Check }

/** What a finished game is judged on: the human player's side of it. */
export type GameRecord = {
  readonly level: number
  readonly difficulty: Difficulty
  readonly won: boolean
  /** How long the game took, in ticks. */
  readonly ticks: number
  /** Resources delivered, all four kinds together. */
  readonly gathered: number
  /** Units trained other than workers. */
  readonly soldiersTrained: number
  readonly unitsTrained: number
  readonly lostUnits: number
  readonly lostBuildings: number
  readonly built: Readonly<Partial<Record<BuildingKind, number>>>
  /** True if player 0 used any cheat code; such a game earns nothing. */
  readonly cheated: boolean
}

/** The medal a win earns, by difficulty. */
export type Medal = 'bronze' | 'silver' | 'gold'

/** Bronze for Beginner, silver for Medium, gold for Hard. */
export const MEDALS: Readonly<Record<Difficulty, Medal>> = { beginner: 'bronze', medium: 'silver', hard: 'gold' }

/** The human player's record of `world`, a game of `level` at `difficulty` whose mission is settled. */
export function recordOf(world: World, level: number, difficulty: Difficulty): GameRecord {
  const me = world.players[0]!
  let unitsTrained = 0
  let soldiersTrained = 0
  for (const [kind, n] of Object.entries(me.trained)) {
    unitsTrained += n ?? 0
    if (kind !== 'worker') soldiersTrained += n ?? 0
  }
  return {
    level,
    difficulty,
    won: world.mission?.outcome === 'won',
    ticks: world.mission?.endTick ?? world.tick,
    gathered: RESOURCE_KINDS.reduce((sum, k) => sum + me.gathered[k], 0),
    soldiersTrained,
    unitsTrained,
    lostUnits: me.lostUnits,
    cheated: usedCheats(world, 0).length > 0,
    lostBuildings: me.lostBuildings,
    built: me.built,
  }
}

/** True if `record` satisfies every condition in `check`; an empty check always holds. */
export function meets(record: GameRecord, check: Check): boolean {
  return (check.underTicks === undefined || record.ticks < check.underTicks)
    && (check.lostUnitsAtMost === undefined || record.lostUnits <= check.lostUnitsAtMost)
    && (check.lostBuildingsAtMost === undefined || record.lostBuildings <= check.lostBuildingsAtMost)
    && (check.without === undefined || (record.built[check.without] ?? 0) === 0)
    && (check.gatheredAtLeast === undefined || record.gathered >= check.gatheredAtLeast)
    && (check.soldiersAtLeast === undefined || record.soldiersTrained >= check.soldiersAtLeast)
}

/** The stars `record` earns on `level`: none for a loss, else 1 for the win, +1 under the target time, +1 for the bonus. */
export function starsFor(level: Level, record: GameRecord): 0 | 1 | 2 | 3 {
  if (!record.won) return 0
  const time = record.ticks < level.stars.underTicks ? 1 : 0
  const bonus = meets(record, level.stars.bonus) ? 1 : 0
  return (1 + time + bonus) as 1 | 2 | 3
}
