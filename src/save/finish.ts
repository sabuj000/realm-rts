/**
 * Finishing a game: scores a settled level, records it into progress with
 * any achievements it earns, works out what it newly unlocked, and saves
 * the result, but only when the save may be written (not a newer version's
 * save, and storage that works). The write is merged with what storage holds
 * now, so another tab's progress isn't lost.
 */
import { recordGame, type Achievement } from '../game/achievements.ts'
import { starsFor, type GameRecord } from '../game/rewards.ts'
import { newUnlocks, type Unlock } from '../game/unlocks.ts'
import type { Level } from '../sim/level.ts'
import { saveMerged, type Loaded, type Store } from './progress.ts'

/** What finishing a game changed: the new progress, the stars, what is new, and whether it reached storage. */
export type Finished = {
  readonly loaded: Loaded
  readonly stars: 0 | 1 | 2 | 3
  readonly news: { readonly achievements: readonly Achievement[]; readonly unlocks: readonly Unlock[] }
  /** False when nothing was written: the save is read-only, the game earned nothing new, or the write failed. */
  readonly saved: boolean
}

/** Scores `record` on `level`, records it into `loaded`'s progress, and saves to `store` if anything changed and saving is allowed. A cheated game changes nothing. */
export function finishGame(loaded: Loaded, store: Store | null, level: Level, record: GameRecord): Finished {
  if (record.cheated) return { loaded, stars: 0, news: { achievements: [], unlocks: [] }, saved: false }
  const stars = starsFor(level, record)
  const { progress, newAchievements } = recordGame(loaded.progress, record, stars)
  const news = { achievements: newAchievements, unlocks: newUnlocks(loaded.progress, progress) }
  if (progress === loaded.progress || !loaded.canSave) return { loaded, stars, news, saved: false }
  const written = saveMerged(store, progress)
  return { loaded: { ...loaded, progress: written ?? progress }, stars, news, saved: written !== null }
}
