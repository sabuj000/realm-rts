/**
 * Which sound effects the game makes, decided from the world alone so it is
 * tested without a browser. The recipes in `sounds.json` are short tones of
 * our own, played by `render/audio.ts`; the game ships no audio files.
 *
 * Sounds follow what the player can know: a fight in the fog is silent, like
 * the arrows `shotShown` hides.
 */
import data from '../data/sounds.json'
import { nextRaidTick, raidsSent } from '../sim/raids.ts'
import type { World } from '../sim/world.ts'
import { shotShown, type Fog } from './fog.ts'

const HUMAN = 0

/** Every sound the game makes. */
export const SOUND_IDS = ['select', 'order', 'error', 'built', 'trained', 'age', 'hit', 'death', 'raid', 'victory', 'defeat', 'cheat'] as const

/** One of `SOUND_IDS`. */
export type SoundId = (typeof SOUND_IDS)[number]

/** How to play a sound: an oscillator shape and its notes in Hz, each `noteMs` long, at volume `gain` (0–1). */
export type SoundRecipe = { readonly wave: OscillatorType; readonly notes: readonly number[]; readonly noteMs: number; readonly gain: number }

/** The recipe for each sound, from `sounds.json`. */
export const SOUND_RECIPES = data.recipes as Readonly<Record<SoundId, SoundRecipe>>

/** The shortest time between two plays of the same sound, so a battle does not buzz. */
export const MIN_GAP_MS: number = data.minGapMs

/** The sum of a count-by-kind record. */
const total = (counts: Readonly<Partial<Record<string, number>>>) => Object.values(counts).reduce<number>((sum, n) => sum + (n ?? 0), 0)

/**
 * The sounds for the human between `prev` and `next` (one or more ticks
 * apart), each once, in a fixed order. Nothing plays once the mission is over.
 */
export function soundsBetween(prev: World, next: World, fog: Fog): SoundId[] {
  if (prev.mission && prev.mission.outcome !== 'playing') return []
  const sounds: SoundId[] = []
  const outcome = next.mission?.outcome
  if (outcome === 'won') sounds.push('victory')
  if (outcome === 'lost') sounds.push('defeat')
  const before = prev.players[HUMAN]
  const after = next.players[HUMAN]
  if (before && after) {
    if (after.age > before.age) sounds.push('age')
    if (total(after.built) > total(before.built)) sounds.push('built')
    if (total(after.trained) > total(before.trained)) sounds.push('trained')
  }
  // The raid schedule runs on every map; only a standing camp actually sends bandits.
  if (raidsSent(next) > raidsSent(prev) && nextRaidTick(prev) !== null) sounds.push('raid')
  if (before && after && after.lostUnits > before.lostUnits) sounds.push('death')
  if (next.shots.some((shot) => shotShown(fog, shot))) sounds.push('hit')
  return sounds
}

/** A gate that lets each sound through at most once every `minGapMs`; `nowMs` is any steady clock. */
export function createThrottle(minGapMs: number): (id: SoundId, nowMs: number) => boolean {
  const last = new Map<SoundId, number>()
  return (id, nowMs) => {
    const previous = last.get(id)
    if (previous !== undefined && nowMs - previous < minGapMs) return false
    last.set(id, nowMs)
    return true
  }
}
