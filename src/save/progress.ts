/**
 * Saved progress: the stars won per level and difficulty, earned
 * achievements and chosen settings, kept in the browser's `localStorage`.
 *
 * Every read is checked, so a damaged or hand-edited save never crashes the
 * game: it loads as empty progress, and its text is copied aside first. A
 * save written by a newer version of the game is left untouched. When
 * storage is blocked, the game plays on and keeps progress for the session.
 * The store is passed in (`Store`), so tests use a plain map.
 */
import achievementData from '../data/achievements.json' with { type: 'json' }
import unlockData from '../data/unlocks.json' with { type: 'json' }
import { MEDALS, type GameRecord, type Medal } from '../game/rewards.ts'
import { DIFFICULTIES, isDifficulty, type Difficulty } from '../sim/difficulty.ts'
import { LEVEL_COUNT } from '../sim/level.ts'

/** Where progress is kept. */
export const SAVE_KEY = 'realm-rts.progress'
/** Legacy: milestone 8 wrote this at load to test writes. Loading now deletes it; nothing writes it. */
export const PROBE_KEY = 'realm-rts.probe'
/** Where an unreadable save is copied before it is replaced. */
export const BACKUP_KEY = 'realm-rts.progress.backup'
/** Where a 1.x save is copied when it becomes a player on this device (the original is left in place). */
export const BACKUP_V1_KEY = 'realm-rts.progress.v1'
/** The save format this code reads and writes; raise it when the format changes. */
export const SAVE_VERSION = 1

/** Best stars per difficulty won, for one level. */
export type LevelBest = Readonly<Partial<Record<Difficulty, 1 | 2 | 3>>>

/** Choices the player makes on the rewards screen. */
export type Settings = {
  readonly banner: string
  readonly buildingStyle: string
  /** Detailed draws trees, rocks and building shapes; Simple keeps flat colours for slower machines. */
  readonly graphics: Graphics
  /** Whether the game plays its sound effects. */
  readonly sound: 'on' | 'off'
}

/** The two graphics settings. */
export type Graphics = 'detailed' | 'simple'

/** Everything saved between visits. */
export type Progress = {
  readonly version: 1
  /** Keyed by level number, 1–10. */
  readonly levels: Readonly<Record<number, LevelBest>>
  /** Ids of earned achievements, in the order they were earned. */
  readonly achievements: readonly string[]
  readonly settings: Settings
  /** True once this player has seen the opening story; left out (not false) until then, so older saves read the same. */
  readonly storySeen?: true
}

/** Just the two methods of `localStorage` this module uses, so tests can pass a fake. */
export type Store = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  /** Optional, so a minimal store still works; used only to delete the legacy probe key. */
  removeItem?(key: string): void
}

/** Progress as loaded, and whether it may be written back. `note` is shown once to the player. */
export type Loaded = { readonly progress: Progress; readonly canSave: boolean; readonly note: string | null }

const DEFAULT_SETTINGS: Settings = { banner: 'blue', buildingStyle: 'plain', graphics: 'detailed', sound: 'on' }
const NEWER_NOTE = 'This progress was saved by a newer version of the game, so it won\'t be changed, and every level is open.'
const BLOCKED_NOTE = 'Progress can\'t be saved in this browser, so every level is open.'
const UNREADABLE_NOTE = 'Your saved progress couldn\'t be read, so the campaign starts again. A copy of it was kept.'
const NEWER_FILE = 'This file comes from a newer version of the game.'
// Read from the data files, not the achievement and unlock modules, which import this one.
const ACHIEVEMENT_IDS = new Set(achievementData.map((a) => a.id))
const BANNER_IDS = new Set(unlockData.filter((u) => u.kind === 'banner').map((u) => u.id))
const STYLE_IDS = new Set(unlockData.filter((u) => u.kind === 'buildingStyle').map((u) => u.id))

/** Progress for a player who has done nothing yet. */
export function emptyProgress(): Progress {
  return { version: 1, levels: {}, achievements: [], settings: DEFAULT_SETTINGS }
}

/** A plain object (not an array or null). */
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Reads saved progress from `text`, or says what is wrong with it. Only the
 * shape this version writes is accepted. Unknown achievement ids are
 * dropped, and unknown settings fall back to the defaults.
 */
export function parseProgress(text: string): Progress | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: 'This is not a progress file.' }
  }
  if (!isRecord(data) || typeof data.version !== 'number') return { error: 'This is not a progress file.' }
  if (data.version > SAVE_VERSION) return { error: NEWER_FILE }
  if (data.version !== SAVE_VERSION || !isRecord(data.levels) || !Array.isArray(data.achievements)) return { error: 'This progress file is damaged.' }

  const levels: Record<number, LevelBest> = {}
  for (const [key, best] of Object.entries(data.levels)) {
    const n = Number(key)
    if (!Number.isInteger(n) || n < 1 || n > LEVEL_COUNT || String(n) !== key || !isRecord(best)) return { error: 'This progress file is damaged.' }
    const kept: Partial<Record<Difficulty, 1 | 2 | 3>> = {}
    for (const [d, stars] of Object.entries(best)) {
      if (!isDifficulty(d) || (stars !== 1 && stars !== 2 && stars !== 3)) return { error: 'This progress file is damaged.' }
      kept[d] = stars
    }
    levels[n] = kept
  }
  if (!data.achievements.every((id) => typeof id === 'string')) return { error: 'This progress file is damaged.' }
  const settings = isRecord(data.settings) ? data.settings : {}
  return {
    version: 1,
    levels,
    achievements: [...new Set(data.achievements as string[])].filter((id) => ACHIEVEMENT_IDS.has(id)),
    settings: {
      banner: typeof settings.banner === 'string' && BANNER_IDS.has(settings.banner) ? settings.banner : DEFAULT_SETTINGS.banner,
      buildingStyle: typeof settings.buildingStyle === 'string' && STYLE_IDS.has(settings.buildingStyle) ? settings.buildingStyle : DEFAULT_SETTINGS.buildingStyle,
      graphics: settings.graphics === 'simple' ? 'simple' : DEFAULT_SETTINGS.graphics,
      sound: settings.sound === 'off' ? 'off' : DEFAULT_SETTINGS.sound,
    },
    ...(data.storySeen === true ? { storySeen: true as const } : {}),
  }
}

/** `progress` marked as having seen the opening story. */
export function markStorySeen(progress: Progress): Progress {
  return { ...progress, storySeen: true }
}

/**
 * Loads progress from `store` (null when the browser has none). Unreadable
 * text is copied to `BACKUP_KEY` and empty progress is used, with a note
 * saying so. A newer
 * version's save gives empty progress that is never saved. Storage that
 * can't be read, or can be read but refuses a write (blocked, or full),
 * keeps what was read but marks it unsaveable, with a note for the player.
 */
export function loadProgress(store: Store | null): Loaded {
  let text: string | null
  try {
    if (!store) throw new Error('no storage')
    text = store.getItem(SAVE_KEY)
  } catch {
    return { progress: emptyProgress(), canSave: false, note: BLOCKED_NOTE }
  }
  const parsed = text === null ? emptyProgress() : parseProgress(text)
  if ('error' in parsed && parsed.error === NEWER_FILE) return { progress: emptyProgress(), canSave: false, note: NEWER_NOTE }
  const progress = 'error' in parsed ? emptyProgress() : parsed
  try {
    // An unreadable save is kept aside. Otherwise writing the save back unchanged (or, in a fresh
    // browser, the empty one) finds out now, not after a win, whether saving works.
    if ('error' in parsed) store.setItem(BACKUP_KEY, text!)
    else store.setItem(SAVE_KEY, text ?? JSON.stringify(progress))
  } catch {
    return { progress, canSave: false, note: BLOCKED_NOTE }
  }
  try {
    store.removeItem?.(PROBE_KEY)
  } catch {
    // A leftover key that can't be deleted costs nothing.
  }
  return { progress, canSave: true, note: 'error' in parsed ? UNREADABLE_NOTE : null }
}

/** Writes `progress` to `store`; false when there is no store or the write fails (blocked, or full). */
export function saveProgress(store: Store | null, progress: Progress): boolean {
  if (!store) return false
  try {
    store.setItem(SAVE_KEY, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}

/**
 * Both saves in one: the best stars per level and difficulty, every
 * achievement from either (`stored`'s first), `mine`'s settings, and the
 * story as seen if either has seen it. Used
 * before a write, so a game finished in one tab doesn't erase what another
 * tab saved since this one loaded.
 */
export function mergeProgress(stored: Progress, mine: Progress): Progress {
  const levels: Record<number, LevelBest> = { ...stored.levels }
  for (const [key, best] of Object.entries(mine.levels)) {
    const n = Number(key)
    const merged: Partial<Record<Difficulty, 1 | 2 | 3>> = { ...levels[n] }
    for (const [d, stars] of Object.entries(best) as [Difficulty, 1 | 2 | 3][]) merged[d] = Math.max(merged[d] ?? 0, stars) as 1 | 2 | 3
    levels[n] = merged
  }
  const storySeen = stored.storySeen === true || mine.storySeen === true
  return { version: 1, levels, achievements: [...new Set([...stored.achievements, ...mine.achievements])], settings: mine.settings, ...(storySeen ? { storySeen: true as const } : {}) }
}

/**
 * Writes `progress` merged with whatever `store` holds now (see
 * `mergeProgress`), and returns what was written, or null when the write
 * failed. An unreadable stored save is replaced.
 */
export function saveMerged(store: Store | null, progress: Progress): Progress | null {
  let merged = progress
  try {
    const text = store?.getItem(SAVE_KEY) ?? null
    const stored = text === null ? null : parseProgress(text)
    if (stored && !('error' in stored)) merged = mergeProgress(stored, progress)
  } catch {
    // Unreadable now: the write below fails too, or replaces it.
  }
  return saveProgress(store, merged) ? merged : null
}

/** `progress` with a finished game added; a best is never lowered, and a loss (0 stars) changes nothing. */
export function recordResult(progress: Progress, record: GameRecord, stars: 0 | 1 | 2 | 3): Progress {
  if (stars === 0) return progress
  const best = progress.levels[record.level] ?? {}
  if ((best[record.difficulty] ?? 0) >= stars) return progress
  return { ...progress, levels: { ...progress.levels, [record.level]: { ...best, [record.difficulty]: stars } } }
}

/** All stars earned: for each level, the best on any difficulty. At most 30. */
export function starTotal(progress: Progress): number {
  let total = 0
  for (const best of Object.values(progress.levels)) total += Math.max(0, ...Object.values(best))
  return total
}

/** The medal for the hardest difficulty a level was won on, or null if it wasn't won. */
export function bestMedal(best: LevelBest): Medal | null {
  for (let i = DIFFICULTIES.length - 1; i >= 0; i--) if (best[DIFFICULTIES[i]!] !== undefined) return MEDALS[DIFFICULTIES[i]!]
  return null
}

/** Progress as the text of a file the player can keep. */
export function exportProgress(progress: Progress): string {
  return JSON.stringify(progress, null, 2)
}

/** Progress from a file the player chose, or why it can't be used. */
export function importProgress(text: string): Progress | { error: string } {
  return parseProgress(text)
}

/** What a player's export file holds: their name, progress and game in progress, never their save code. */
type PlayerFile = { kind: 'realm-rts-player'; name: string; progress: Progress; game: string | null }

/** A player's progress and game in progress as a file to keep or move by hand. The save code stays out: the file may be shared. */
export function exportPlayer(player: { readonly name: string; readonly progress: Progress; readonly game: string | null }): string {
  const file: PlayerFile = { kind: 'realm-rts-player', name: player.name, progress: player.progress, game: player.game }
  return JSON.stringify(file, null, 2)
}

/** Progress and any game in progress from a file the player chose (a player file, or a 1.x progress file), or why it can't be used. */
export function importPlayer(text: string): { progress: Progress; game: string | null } | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return parseProgress(text) as { error: string }
  }
  if (typeof data !== 'object' || data === null || (data as { kind?: unknown }).kind !== 'realm-rts-player') {
    const progress = parseProgress(text)
    return 'error' in progress ? progress : { progress, game: null }
  }
  const file = data as Partial<PlayerFile>
  const progress = parseProgress(JSON.stringify(file.progress ?? null))
  if ('error' in progress) return progress
  return { progress, game: typeof file.game === 'string' ? file.game : null }
}
