// Tests for the goal text shown in menus, the briefing and the HUD.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { goalHeadline } from '../../src/game/objectives.ts'

const headline = (n: number) => goalHeadline(levelByNumber(n)!.goal)

describe('objectives', () => {
  it('headlines', () => {
    expect(headline(1)).toBe('Gather 200 of each resource')
    expect(headline(2)).toBe('Build a barracks and train 10 soldiers')
    expect(headline(3)).toBe('Survive 5 raids')
    expect(headline(4)).toBe('Destroy the bandit camp')
    expect(headline(5)).toBe('Advance to the Kingdom age')
    expect(headline(6)).toBe('Bring the caravan to the marked place')
    expect(headline(7)).toBe('Hold all 3 flags for 3:00')
    expect(headline(8)).toBe('Defeat the enemy')
    expect(headline(9)).toBe('Defeat both enemies')
    expect(headline(10)).toBe('Destroy the enemy town center')
  })
})
