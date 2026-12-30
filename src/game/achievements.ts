/**
 * Achievements: 15 goals beyond the levels themselves, listed in
 * `src/data/achievements.json`, and the function that records a finished
 * game into progress along with any achievements it earns.
 *
 * A rule is a win (optionally of one level, on one difficulty, meeting a
 * `Check`), the whole campaign won, or a star total. Achievements are only
 * ever added, never taken away.
 */
import data from '../data/achievements.json' with { type: 'json' }
import { recordResult, starTotal, type Progress } from '../save/progress.ts'
import type { Difficulty } from '../sim/difficulty.ts'
import { LEVEL_COUNT } from '../sim/level.ts'
import { meets, type Check, type GameRecord } from './rewards.ts'

/** When an achievement is earned. */
export type AchievementRule =
  | { readonly type: 'win'; readonly level?: number; readonly difficulty?: Difficulty; readonly check?: Check }
  /** Every level won (on `difficulty`, if given). */
  | { readonly type: 'campaign'; readonly difficulty?: Difficulty }
  | { readonly type: 'stars'; readonly total: number }

/** One achievement: its id (kept in saves), its name, and the rule in plain words. */
export type Achievement = { readonly id: string; readonly name: string; readonly text: string; readonly when: AchievementRule }

/** Every achievement, in the order the rewards screen lists them. */
export const ACHIEVEMENTS: readonly Achievement[] = data as unknown as Achievement[]

/** True if `rule` holds for `record`, judged against `progress` that already includes it. */
function holds(rule: AchievementRule, record: GameRecord, progress: Progress): boolean {
  switch (rule.type) {
    case 'win':
      return record.won
        && (rule.level === undefined || rule.level === record.level)
        && (rule.difficulty === undefined || rule.difficulty === record.difficulty)
        && meets(record, rule.check ?? {})
    case 'campaign':
      for (let n = 1; n <= LEVEL_COUNT; n++) {
        const best = progress.levels[n] ?? {}
        if (rule.difficulty ? best[rule.difficulty] === undefined : Object.keys(best).length === 0) return false
      }
      return true
    case 'stars':
      return starTotal(progress) >= rule.total
  }
}

/** Ids of achievements `record` earns that `progress` (which already includes the record) doesn't hold yet. */
export function earnedBy(record: GameRecord, progress: Progress): string[] {
  return ACHIEVEMENTS.filter((a) => !progress.achievements.includes(a.id) && holds(a.when, record, progress)).map((a) => a.id)
}

/** `progress` with a finished game and the achievements it earns added, and those achievements. */
export function recordGame(progress: Progress, record: GameRecord, stars: 0 | 1 | 2 | 3): { progress: Progress; newAchievements: Achievement[] } {
  const withResult = recordResult(progress, record, stars)
  const ids = earnedBy(record, withResult)
  if (ids.length === 0) return { progress: withResult, newAchievements: [] }
  return {
    progress: { ...withResult, achievements: [...withResult.achievements, ...ids] },
    newAchievements: ACHIEVEMENTS.filter((a) => ids.includes(a.id)),
  }
}
