/**
 * When the game in progress is saved on this device: every 30 seconds of
 * play, at once (synchronously, as the page may be closing) when the player
 * leaves or hides the page, and cleared when the level ends. What "save"
 * does is up to the caller; this only decides when.
 */
import type { SavedGame } from '../save/game.ts'

/** How often the game in progress is saved during play. */
export const AUTOSAVE_MS = 30_000
/** Why a save happened: during play, on leaving the page, or at the end (which clears it). */
export type SaveReason = 'play' | 'leave' | 'end'

/**
 * An autosave that passes `snapshot()` to `save` when it is time, or null at
 * the end. `now` starts the 30 seconds; `tick` is given the time each frame.
 */
export function createAutosave(save: (game: SavedGame | null, reason: SaveReason) => void, snapshot: () => SavedGame, now: () => number) {
  let last = now()
  let ended = false
  return {
    /** Saves once 30 s have passed since the last save. */
    tick(nowMs: number): void {
      if (ended || nowMs - last < AUTOSAVE_MS) return
      last = nowMs
      save(snapshot(), 'play')
    },
    /** Saves now, before returning. */
    leave(): void {
      if (ended) return
      last = now()
      save(snapshot(), 'leave')
    },
    /** Clears the saved game; nothing is saved after this. */
    end(): void {
      if (ended) return
      ended = true
      save(null, 'end')
    },
  }
}
