/**
 * A game in progress as text, so it can be kept on the device and sent to
 * the save service: the world, the fog, where the camera was, and what was
 * being played. Byte arrays and maps, which JSON can't hold, are written as
 * tagged values. Text that is damaged, or was saved under other game rules,
 * is refused rather than continued wrong.
 */
import type { Difficulty } from '../sim/difficulty.ts'
import type { World } from '../sim/world.ts'
import { createFog, type Fog } from '../game/fog.ts'
import { GAME_RULES_VERSION } from './rules.ts'

/** What was being played: a campaign level or free play from a seed, at a difficulty. */
export type GameStart =
  | { readonly kind: 'level'; readonly level: number; readonly difficulty: Difficulty }
  | { readonly kind: 'free'; readonly seed: number; readonly difficulty: Difficulty }

/** Everything needed to carry on a game where it was left. */
export type SavedGame = {
  /** The rules version it was played under. */
  readonly rules: number
  readonly start: GameStart
  readonly world: World
  /** The fog: tiles ever seen, and tiles seen at the moment it was saved. */
  readonly explored: Uint8Array
  readonly visible: Uint8Array
  /** True when `clear skies` had lifted the fog for good. */
  readonly clearSkies: boolean
  /** The centre of the view, in world pixels. */
  readonly camera: { readonly x: number; readonly y: number }
  /** When it was saved, in milliseconds since 1970. */
  readonly savedAt: number
}

/** Shown once when a saved game can't be continued under this version's rules. */
export const GAME_DROPPED_NOTE = 'Your saved game was made by an older version of the game and couldn\'t be continued. Your stars and rewards are kept.'
const DAMAGED = 'The saved game is damaged.'

/** Bytes as base64, in chunks so a large map doesn't overflow the argument list. */
export function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** Bytes from base64 text. */
export function fromBase64(text: string): Uint8Array {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** `game` as text. */
export function encodeGame(game: SavedGame): string {
  return JSON.stringify(game, (_key, value: unknown) => {
    if (value instanceof Uint8Array) return { $u8: toBase64(value) }
    if (value instanceof Map) return { $map: [...value] }
    return value
  })
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const DIFFICULTIES = new Set(['beginner', 'medium', 'hard'])

/** True when `start` names a level or free play at a known difficulty. */
function validStart(start: unknown): boolean {
  if (!isRecord(start) || !DIFFICULTIES.has(start.difficulty as string)) return false
  if (start.kind === 'level') return Number.isInteger(start.level)
  return start.kind === 'free' && Number.isInteger(start.seed)
}

/** The game saved in `text`, or why it can't be continued. */
export function decodeGame(text: string): SavedGame | { error: string } {
  let value: unknown
  try {
    value = JSON.parse(text, (_key, v: unknown) => {
      if (isRecord(v) && typeof v.$u8 === 'string') return fromBase64(v.$u8)
      if (isRecord(v) && Array.isArray(v.$map)) return new Map(v.$map as [unknown, unknown][])
      return v
    })
  } catch {
    return { error: DAMAGED }
  }
  if (!isRecord(value) || typeof value.rules !== 'number') return { error: DAMAGED }
  if (value.rules !== GAME_RULES_VERSION) return { error: GAME_DROPPED_NOTE }
  const world = value.world
  if (!validStart(value.start) || !isRecord(world) || typeof world.tick !== 'number' || !isRecord(world.terrain)) return { error: DAMAGED }
  const size = (world.mapWidth as number) * (world.mapHeight as number)
  const sized = (a: unknown): boolean => a instanceof Uint8Array && a.length === size
  if (!sized(world.terrain.tiles) || !sized(value.explored) || !sized(value.visible) || !(world.taken instanceof Map)) return { error: DAMAGED }
  if (!isRecord(value.camera) || typeof value.camera.x !== 'number' || typeof value.camera.y !== 'number' || typeof value.savedAt !== 'number') return { error: DAMAGED }
  return value as unknown as SavedGame
}

/** The fog as it was saved with `game`. */
export function fogFrom(game: SavedGame): Fog {
  const fog = createFog(game.world)
  fog.explored.set(game.explored)
  fog.visible.set(game.visible)
  fog.clear = game.clearSkies
  return fog
}

/** When the game in `text` was saved, read without rebuilding it; null when it can't be read. */
export function savedAtOf(text: string): number | null {
  try {
    const value: unknown = JSON.parse(text)
    return isRecord(value) && typeof value.savedAt === 'number' ? value.savedAt : null
  } catch {
    return null
  }
}
