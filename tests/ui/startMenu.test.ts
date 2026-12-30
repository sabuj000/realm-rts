// Tests for the pure parts of the difficulty menu.
import { describe, it, expect } from 'vitest'
import { DIFFICULTIES } from '../../src/sim/difficulty.ts'
import { DIFFICULTY_TEXT, difficultyFromUrl } from '../../src/ui/startMenu.ts'

describe('start menu', () => {
  it('difficultyFromUrl reads only the three names', () => {
    expect(difficultyFromUrl('?difficulty=beginner')).toBe('beginner')
    expect(difficultyFromUrl('?seed=2&difficulty=hard')).toBe('hard')
    for (const search of ['?difficulty=HARD', '?difficulty=', '']) expect(difficultyFromUrl(search)).toBeNull()
  })

  it('every difficulty has a name and a blurb', () => {
    expect(DIFFICULTIES.map((d) => DIFFICULTY_TEXT[d].name)).toEqual(['Beginner', 'Medium', 'Hard'])
    for (const d of DIFFICULTIES) expect(DIFFICULTY_TEXT[d].blurb.length).toBeGreaterThan(0)
  })
})
