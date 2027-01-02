/**
 * HUD choices kept on this device only, such as whether the goal panel is
 * folded. They are not part of a player's progress, so they never travel in
 * a save code or to the save service, and losing them costs nothing.
 */
import type { Store } from './progress.ts'

/** Where the HUD choices are kept. */
export const HUD_KEY = 'realm-rts.hud'

/** True if the player folded the goal panel last time; open when nothing readable is stored. */
export function loadGoalFolded(store: Store | null): boolean {
  try {
    const data: unknown = JSON.parse(store?.getItem(HUD_KEY) ?? 'null')
    return typeof data === 'object' && data !== null && (data as { goalFolded?: unknown }).goalFolded === true
  } catch {
    return false
  }
}

/** Remembers whether the goal panel is folded; a store that refuses is ignored. */
export function saveGoalFolded(store: Store | null, folded: boolean): void {
  try {
    store?.setItem(HUD_KEY, JSON.stringify({ goalFolded: folded }))
  } catch {
    // Storage is full or blocked: the choice lasts for this match only.
  }
}
