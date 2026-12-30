// Tests for the pure parts of the level menu and briefing.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { briefingText, levelForKey, levelFromUrl, menuEntries } from '../../src/ui/levelMenu.ts'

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
    const entries = menuEntries()
    expect(entries).toHaveLength(10)
    expect(entries[0]).toEqual({ number: 1, label: '1. First Harvest', goal: 'Gather 200 of each resource' })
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
    expect(briefingText(level, 'medium').hint).toBeNull()
    expect(briefingText(level, 'hard').hint).toBeNull()
  })
})
