// Tests for typing cheat codes: matching typed text, the replies, and when the console may open.
import { describe, it, expect } from 'vitest'
import { canOpenConsole, cheatFor, cheatReply, CHEATS } from '../../src/game/cheats.ts'
import { CHEAT_IDS } from '../../src/sim/cheats.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld, type World } from '../../src/sim/world.ts'

const level1 = (): World => createLevelWorld(levelByNumber(1)!, 'medium')
const ended = (outcome: 'won' | 'lost'): World => {
  const w = level1()
  return { ...w, mission: { ...w.mission!, outcome, endTick: 10 } }
}

describe('cheat codes', () => {
  it('every code is matched, ignoring case and spaces', () => {
    expect(cheatFor('  Golden   HOUR ')).toBe('golden-hour')
    for (const c of CHEATS) expect(cheatFor(c.words)).toBe(c.id)
    expect(CHEATS.map((c) => c.id)).toEqual([...CHEAT_IDS])
  })

  it('near misses are unknown', () => {
    for (const typed of ['goldenhour', 'golden hour!', '', '   ', 'harvest moon', 'toString', '__proto__']) expect(cheatFor(typed)).toBeNull()
  })

  it('replies', () => {
    const w = level1()
    expect(cheatReply(w, null)).toBe('Unknown code.')
    expect(CHEATS.map((c) => cheatReply(w, c.id))).toEqual([
      '+1000 food', '+1000 wood', '+1000 stone', '+1000 gold', 'The fog lifts.', 'Buildings finish at once.', 'Victory!',
    ])
    expect(cheatReply(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }), 'victory-now')).toBe("There's no level to win here.")
    expect(cheatReply(ended('lost'), 'victory-now')).toBe("There's no level to win here.")
  })

  it("the console can't open once the level is over", () => {
    expect(canOpenConsole(level1())).toBe(true)
    expect(canOpenConsole(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }))).toBe(true)
    expect(canOpenConsole(ended('won'))).toBe(false)
    expect(canOpenConsole(ended('lost'))).toBe(false)
  })

  it('the code words are original', () => {
    expect(CHEATS.map((c) => c.words)).toEqual(['full larder', 'timber', 'bedrock', 'golden hour', 'clear skies', 'quick hands', 'victory now'])
  })

  it('replies show the cheat amount', () => {
    const food = CHEATS.find((c) => c.id === 'full-larder')!
    expect(food.reply).toContain('{amount}')
    expect(cheatReply(level1(), 'full-larder')).toBe('+1000 food')
  })
})
