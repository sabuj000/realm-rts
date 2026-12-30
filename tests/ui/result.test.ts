// Tests for the pure parts of the result screen.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { newMission } from '../../src/sim/mission.ts'
import { formatTime, resultLinks, resultText } from '../../src/ui/result.ts'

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
})
