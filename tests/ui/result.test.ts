// Tests for the pure parts of the result screen.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { newMission } from '../../src/sim/mission.ts'
import { formatTime, resultLinks, resultText, resultView } from '../../src/ui/result.ts'
import { ACHIEVEMENTS } from '../../src/game/achievements.ts'
import { UNLOCKS } from '../../src/game/unlocks.ts'
import type { GameRecord } from '../../src/game/rewards.ts'

const rec = (over: Partial<GameRecord> = {}): GameRecord => ({
  level: 1, difficulty: 'hard', won: true, ticks: 100, gathered: 1234, soldiersTrained: 0, unitsTrained: 7, lostUnits: 0, lostBuildings: 0, built: {}, cheated: false, ...over,
})

describe('result screen', () => {
  it('a win below level 10 offers the next level first', () => {
    expect(resultLinks(3, 'medium', 'won')).toEqual([
      { label: 'Next level', href: '?level=4&difficulty=medium' },
      { label: 'Play again', href: '?level=3&difficulty=medium' },
      { label: 'All levels', href: '?' },
    ])
  })

  it('a win on level 10 and a loss have no next level', () => {
    expect(resultLinks(10, 'hard', 'won').map((l) => l.label)).toEqual(['Play again', 'All levels'])
    expect(resultLinks(4, 'beginner', 'lost')[0]).toEqual({ label: 'Play again', href: '?level=4&difficulty=beginner' })
  })

  it('formatTime shows minutes and seconds', () => {
    expect(formatTime(1500, 20)).toBe('1:15')
    expect(formatTime(0, 20)).toBe('0:00')
    expect(formatTime(72_000, 20)).toBe('60:00')
  })

  it('the result shows the outcome, the message and the time', () => {
    const level = levelByNumber(1)!
    const won = { ...newMission(level.goal), outcome: 'won' as const, endTick: 2400 }
    expect(resultText(level, won, 20)).toEqual({ title: 'Victory', message: level.victory, time: 'Time: 2:00' })
    expect(resultText(level, { ...won, outcome: 'lost' }, 20).title).toBe('Defeat')
  })

  it('the victory view lists stats, stars, medal and what is new', () => {
    const news = { achievements: ACHIEVEMENTS.filter((a) => a.id === 'first-victory'), unlocks: UNLOCKS.filter((u) => u.id === 'green') }
    const view = resultView(rec(), 2, news)
    expect(view.stars).toBe(2)
    expect(view.lines).toEqual([
      'Units trained: 7', 'Resources gathered: 1,234', '2 of 3 stars', 'Gold medal', 'Achievement: First Light', 'Unlocked: Green banner',
    ])
  })

  it('a defeat lists the stats but no stars or medal', () => {
    const view = resultView(rec({ won: false }), 0, { achievements: [], unlocks: [] })
    expect(view).toEqual({ stars: 0, lines: ['Units trained: 7', 'Resources gathered: 1,234'] })
  })

  it('a win that could not be saved says so on the card', () => {
    const view = resultView(rec(), 2, { achievements: [], unlocks: [] }, true)
    expect(view.lines.at(-1)).toBe('These stars could not be saved in this browser.')
    expect(resultView(rec(), 2, { achievements: [], unlocks: [] }).lines).not.toContain('These stars could not be saved in this browser.')
  })

  it('a cheated win says why it earns nothing', () => {
    expect(resultView(rec({ cheated: true }), 0, { achievements: [], unlocks: [] })).toEqual({
      stars: 0,
      lines: ['Units trained: 7', 'Resources gathered: 1,234', 'Cheats were used, so this game earns no stars or rewards.'],
    })
  })

  it('no Next level when the next level is locked', () => {
    expect(resultLinks(3, 'medium', 'won', false).map((l) => l.label)).toEqual(['Play again', 'All levels'])
    expect(resultLinks(3, 'medium', 'won', true).map((l) => l.label)).toEqual(['Next level', 'Play again', 'All levels'])
  })
})
