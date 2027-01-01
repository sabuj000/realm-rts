/**
 * The menu theme as a list of notes: an original 16-bar tune in D minor that
 * turns to F major, with a melody, a slow bass and a soft pad of held
 * chords, written in `src/data/theme.json` as note names and lengths in
 * beats. `src/render/music.ts` plays it on a loop; this module only works
 * out when each note starts, so it can be tested without a browser.
 */
import data from '../data/theme.json' with { type: 'json' }

/** One note of the theme: which part plays it, its pitch in hertz, when it starts and how long it lasts in seconds from the start of the loop, and how loud it is. */
export type ThemeNote = {
  readonly voice: 'melody' | 'bass' | 'pad'
  readonly freq: number
  readonly startS: number
  readonly durS: number
  readonly gain: number
}

const BEAT_S = 60 / data.bpm

/** The loop's length in seconds: every bar, at the theme's tempo. */
export const THEME_LOOP_S = data.bars * data.beatsPerBar * BEAT_S

const SEMITONES: Readonly<Record<string, number>> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }

/** The pitch of a note name such as "A4", "C#5" or "Bb1", in hertz (A4 = 440). */
export function noteFreq(name: string): number {
  const match = /^([A-G])(#|b)?(\d)$/.exec(name)
  if (!match) throw new Error(`Bad note name ${name}`)
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0
  const semitones = SEMITONES[match[1]!]! + accidental + (Number(match[3]) - 4) * 12
  return 440 * 2 ** (semitones / 12)
}

/** A part written as [note, beats] pairs, one after another; "r" is a rest. */
function line(voice: ThemeNote['voice'], gain: number, notes: readonly (readonly [string, number])[]): ThemeNote[] {
  const out: ThemeNote[] = []
  let beat = 0
  for (const [name, beats] of notes) {
    if (name !== 'r') out.push({ voice, freq: noteFreq(name), startS: beat * BEAT_S, durS: beats * BEAT_S, gain })
    beat += beats
  }
  return out
}

let schedule: readonly ThemeNote[] | null = null

/** Every note of one loop of the theme, melody first, then bass, then pad. */
export function themeSchedule(): readonly ThemeNote[] {
  schedule ??= [
    ...line('melody', data.melody.gain, data.melody.notes as [string, number][]),
    ...line('bass', data.bass.gain, data.bass.notes as [string, number][]),
    ...data.pad.chords.flatMap((chord, bar) =>
      chord.map((name) => ({ voice: 'pad' as const, freq: noteFreq(name), startS: bar * data.beatsPerBar * BEAT_S, durS: data.beatsPerBar * BEAT_S, gain: data.pad.gain })),
    ),
  ]
  return schedule
}

/** True when the theme may play: Sound is on and a menu (or the story) is showing, not the game. */
export function musicShouldPlay(sound: 'on' | 'off', screen: 'menu' | 'game'): boolean {
  return sound === 'on' && screen === 'menu'
}
