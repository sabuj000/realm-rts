/**
 * Difficulty: how the computer opponent plays on Beginner, Medium and Hard.
 *
 * Difficulty changes behaviour as well as numbers: when the first attack
 * comes, whether the enemy answers the player's army with counters, and
 * whether it pulls back wounded soldiers. The values live in
 * `src/data/difficulty.json`.
 */
import data from '../data/difficulty.json' with { type: 'json' }
import type { Age } from './research.ts'

/** The three difficulty levels. */
export type Difficulty = 'beginner' | 'medium' | 'hard'

/** Every difficulty, easiest first. */
export const DIFFICULTIES: readonly Difficulty[] = ['beginner', 'medium', 'hard']

/** The settings for one difficulty. Percentages are whole numbers, so the arithmetic stays exact. */
export type DifficultySettings = {
  /** The enemy's starting resources, as a percentage of the normal start. */
  readonly startStockPercent: number
  /** What the enemy's deliveries are worth, as a percentage of the load. */
  readonly gatherPercent: number
  /** The earliest tick the enemy's first attack wave may leave. */
  readonly firstAttackTick: number
  /** Chance, in percent, that a soldier the enemy trains is the counter to the player's army. */
  readonly counterPercent: number
  /** Enemy soldiers at or below this percentage of their hit points retreat; null means they never do. */
  readonly retreatPercent: number | null
  /** When hints are shown; used by the levels from milestone 7. */
  readonly hints: 'always' | 'onRequest' | 'never'
  /** Soldiers needed for attack wave k: `base + perWave × k`, as `[base, perWave]`. */
  readonly waveSize: readonly [number, number]
  /** Ticks between one attack wave and the next. */
  readonly waveInterval: number
  /** The furthest age it advances to; build-order steps beyond it are skipped. */
  readonly maxAge: Age
  /** Bandit strength, as a percentage: the size of bandit groups a level places, and of each raid. */
  readonly banditPercent: number
}

/** True if `value` names a difficulty, exactly as written in `DIFFICULTIES`. */
export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value)
}

/** The settings for difficulty `d`. */
export function settingsOf(d: Difficulty): DifficultySettings {
  return data[d] as unknown as DifficultySettings
}
