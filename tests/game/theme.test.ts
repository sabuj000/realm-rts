// Tests for the menu theme: its note schedule and when it may play.
import { describe, it, expect } from 'vitest'
import { THEME_LOOP_S, musicShouldPlay, themeSchedule } from '../../src/game/theme.ts'

describe('menu theme', () => {
  it('loops in 30–40 seconds, every note inside the loop and in a sane range', () => {
    expect(THEME_LOOP_S).toBeGreaterThanOrEqual(30)
    expect(THEME_LOOP_S).toBeLessThanOrEqual(40)
    for (const n of themeSchedule()) {
      expect(n.startS).toBeGreaterThanOrEqual(0)
      expect(n.startS + n.durS).toBeLessThanOrEqual(THEME_LOOP_S + 1e-9)
      expect(n.freq).toBeGreaterThan(40)
      expect(n.freq).toBeLessThan(2000)
      expect(n.gain).toBeGreaterThan(0)
      expect(n.gain).toBeLessThanOrEqual(0.2)
    }
  })

  it('has all three voices, with the melody carrying most notes', () => {
    const notes = themeSchedule()
    const count = (v: string) => notes.filter((n) => n.voice === v).length
    expect(count('bass')).toBeGreaterThan(0)
    expect(count('pad')).toBeGreaterThan(0)
    expect(count('melody')).toBeGreaterThan(count('bass'))
  })

  it('plays only on menus with sound on', () => {
    expect(musicShouldPlay('on', 'menu')).toBe(true)
    expect(musicShouldPlay('off', 'menu')).toBe(false)
    expect(musicShouldPlay('on', 'game')).toBe(false)
    expect(musicShouldPlay('off', 'game')).toBe(false)
  })
})

describe('note names', () => {
  it('tunes A4 to 440 Hz and counts sharps, flats and octaves', async () => {
    const { noteFreq } = await import('../../src/game/theme.ts')
    expect(noteFreq('A4')).toBeCloseTo(440)
    expect(noteFreq('A5')).toBeCloseTo(880)
    expect(noteFreq('C#5')).toBeCloseTo(noteFreq('Db5'))
    expect(noteFreq('D4')).toBeCloseTo(293.66, 1)
    expect(() => noteFreq('H2')).toThrow()
  })

  it('every part fills exactly the 16 bars', async () => {
    const data = (await import('../../src/data/theme.json', { with: { type: 'json' } })).default
    const beats = (notes: readonly (readonly [string, number])[]) => notes.reduce((t, [, b]) => t + b, 0)
    expect(beats(data.melody.notes as [string, number][])).toBe(64)
    expect(beats(data.bass.notes as [string, number][])).toBe(64)
    expect(data.pad.chords).toHaveLength(16)
  })
})
