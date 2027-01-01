// Tests for the pure parts of the level menu and briefing.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { formatTime } from '../../src/game/objectives.ts'
import { briefingText, continueEntry, freePlayAllowed, heldKey, launchButtons, levelForKey, levelFromUrl, levelOpen, menuAction, menuEntries, startLevel } from '../../src/ui/levelMenu.ts'
import { emptyProgress, type Progress } from '../../src/save/progress.ts'
import type { SavedGame } from '../../src/save/game.ts'
import { TICK_RATE } from '../../src/sim/constants.ts'

/** A saved game whose only parts that matter here are how it started and its tick. */
const saved = (start: SavedGame['start'], seconds: number): SavedGame => ({ start, world: { tick: seconds * TICK_RATE } }) as unknown as SavedGame

/** Progress with levels won as given. */
const won = (levels: Progress['levels']): Progress => ({ ...emptyProgress(), levels })

describe('level menu', () => {
  it('levelFromUrl accepts 1–10 only', () => {
    expect(levelFromUrl('?level=1')).toBe(1)
    expect(levelFromUrl('?level=10&difficulty=hard')).toBe(10)
    for (const search of ['?level=0', '?level=11', '?level=abc', '?level=2.5', '?level=', '']) expect(levelFromUrl(search)).toBeNull()
  })

  it('digits pick levels, with 0 for level 10', () => {
    expect(levelForKey('Digit1')).toBe(1)
    expect(levelForKey('Digit9')).toBe(9)
    expect(levelForKey('Digit0')).toBe(10)
    for (const code of ['KeyA', 'Numpad1', 'Enter']) expect(levelForKey(code)).toBeNull()
  })

  it('the menu lists ten levels with their goals', () => {
    const entries = menuEntries(emptyProgress())
    expect(entries).toHaveLength(10)
    expect(entries[0]).toEqual({ number: 1, label: '1. First Harvest', goal: 'Gather 200 of each resource', open: true, stars: 0, medal: null })
    expect(entries[9]!.label).toBe('0. The Ashen Capital')
  })

  it('the briefing shows the hint on beginner only', () => {
    const level = levelByNumber(2)!
    const beginner = briefingText(level, 'beginner')
    expect(beginner.heading).toBe('Level 2: Call to Arms')
    expect(beginner.teaches).toBe('Teaches: Building and training')
    expect(beginner.goal).toBe('Goal: Build a barracks and train 10 soldiers')
    expect(beginner.story).toEqual(level.story)
    expect(beginner.hint).toBe(`Hint: ${level.hint}`)
    expect(beginner.stars).toBe(`Stars: win · win within ${formatTime(level.stars.underTicks, 20)} · ${level.stars.bonusText}`)
    expect(briefingText(level, 'medium').hint).toBeNull()
    expect(briefingText(level, 'hard').hint).toBeNull()
  })

  it('only level 1 is open on a new game', () => {
    expect([1, 2, 10].map((n) => levelOpen(emptyProgress(), n))).toEqual([true, false, false])
  })

  it('winning a level opens the next; losing does not', () => {
    const p = won({ 1: { beginner: 1 } })
    expect([levelOpen(p, 2), levelOpen(p, 3)]).toEqual([true, false])
  })

  it('a locked level in the address opens the menu', () => {
    const p = won({ 1: { hard: 2 } })
    expect(startLevel(p, 7)).toBeNull()
    expect(startLevel(p, 2)).toBe(2)
    expect(startLevel(p, null)).toBeNull()
  })

  it('menu entries show best stars and medal', () => {
    const entries = menuEntries(won({ 1: { beginner: 3, medium: 1 } }))
    expect(entries[0]).toMatchObject({ open: true, stars: 3, medal: 'silver' })
    expect(entries[1]).toMatchObject({ open: true, stars: 0, medal: null })
    expect(entries[2]!.open).toBe(false)
  })

  it('menu keys pick open levels, the rewards screen, and free play once unlocked', () => {
    const p = won({ 1: { hard: 1 } })
    expect(menuAction('Digit2', p)).toEqual({ kind: 'level', number: 2 })
    expect(menuAction('Digit3', p)).toBeNull() // locked
    expect(menuAction('KeyR', p)).toEqual({ kind: 'rewards' })
    expect(menuAction('KeyF', p)).toBeNull()
    expect(menuAction('KeyF', won({ 10: { beginner: 1 } }))).toEqual({ kind: 'freePlay' })
    expect(menuAction('KeyQ', p)).toBeNull()
  })

  it('Continue reads level, difficulty and time played', () => {
    expect(continueEntry(saved({ kind: 'level', level: 6, difficulty: 'medium' }, 12 * 60 + 40))).toEqual({ label: 'Continue: Level 6, Medium — 12:40 played' })
  })

  it('free play shows its seed', () => {
    expect(continueEntry(saved({ kind: 'free', seed: 2, difficulty: 'medium' }, 8 * 60 + 15))).toEqual({ label: 'Continue: Free play, seed 2, Medium — 08:15 played' })
  })

  it('no saved game, no Continue', () => {
    expect(continueEntry(null)).toBeNull()
  })

  it('C continues only when there is a saved game', () => {
    expect(menuAction('KeyC', emptyProgress())).toBeNull()
    expect(menuAction('KeyC', emptyProgress(), false, true)).toEqual({ kind: 'continue' })
  })

  it('P switches player', () => {
    expect(menuAction('KeyP', emptyProgress())).toEqual({ kind: 'switchPlayer' })
  })

  it('free play needs its unlock', () => {
    expect(freePlayAllowed(emptyProgress(), false)).toBe(false)
    expect(freePlayAllowed(emptyProgress(), true)).toBe(true)
    const all = won(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { medium: 1 }])) as Progress['levels'])
    expect(freePlayAllowed(all, false)).toBe(true)
  })

  it('S plays the story', () => expect(menuAction('KeyS', emptyProgress())).toEqual({ kind: 'story' }))

  it('launch buttons: Continue only with a saved game, first; Free play only once allowed; Switch player only with a player', () => {
    const someGame = saved({ kind: 'level', level: 2, difficulty: 'medium' }, 60)
    expect(launchButtons(emptyProgress(), false, null, true).map((b) => b.id)).toEqual(['campaign', 'freePlay', 'rewards', 'switchPlayer', 'story'])
    expect(launchButtons(emptyProgress(), false, someGame, true)[0]!.id).toBe('continue')
    expect(launchButtons(emptyProgress(), false, null, true).find((b) => b.id === 'freePlay')!.enabled).toBe(false)
    expect(launchButtons(emptyProgress(), true, null, true).find((b) => b.id === 'freePlay')!.enabled).toBe(true)
    expect(launchButtons(emptyProgress(), true, null, false).map((b) => b.id)).not.toContain('switchPlayer')
  })

  it('launch buttons carry the keys the menu answers to', () => {
    const keys = Object.fromEntries(launchButtons(emptyProgress(), false, saved({ kind: 'free', seed: 1, difficulty: 'beginner' }, 1), true).map((b) => [b.id, b.key]))
    expect(keys).toEqual({ continue: 'C', campaign: '', freePlay: 'F', rewards: 'R', switchPlayer: 'P', story: 'S' })
  })

  it('a key held down is ignored by the menus, so one held past the story can\'t press on through them', () => {
    expect(heldKey({ repeat: true })).toBe(true)
    expect(heldKey({ repeat: false })).toBe(false)
  })
})
