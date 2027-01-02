// Tests for the HUD's pure text helpers.
import { describe, it, expect } from 'vitest'
import { ageMessages, ageText, difficultyText, hintState, raidText } from '../../src/ui/hud.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createWorld, type World } from '../../src/sim/world.ts'

describe('hud', () => {
  it('raidText returns null when there is no camp', () => {
    expect(raidText(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }))).toBeNull()
  })

  it('raidText counts down to the next raid while a camp stands', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    const camp: World = { ...w, buildings: w.buildings.map((b) => (b.id === 7 ? { ...b, kind: 'raiderCamp' as const } : b)) }
    expect(raidText(camp)).toBe('Next raid 5:00')
  })

  const withAge = (w: World, player: number, age: 0 | 1 | 2): World => ({ ...w, players: w.players.map((p, i) => (i === player ? { ...p, age } : p)) })

  it("ageText shows the player's age", () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(ageText(w, 0)).toBe('Settlement age')
    expect(ageText(withAge(w, 0, 1), 0)).toBe('Kingdom age')
  })

  it("ageMessages reports both sides' advances", () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(ageMessages(w, withAge(w, 0, 1))).toEqual(['You reached the Kingdom age'])
    expect(ageMessages(w, withAge(w, 1, 1))).toEqual(['Your rival reached the Kingdom age'])
    expect(ageMessages(w, w)).toEqual([])
  })

  it('hints start shown on beginner and hidden on medium, the button toggles both, and hard has none', () => {
    expect(hintState('always', false)).toEqual({ button: true, shown: true })
    expect(hintState('always', true)).toEqual({ button: true, shown: false })
    expect(hintState('onRequest', false)).toEqual({ button: true, shown: false })
    expect(hintState('onRequest', true)).toEqual({ button: true, shown: true })
    expect(hintState('never', true)).toEqual({ button: false, shown: false })
  })

  it('the HUD names the difficulty on levels without a computer player', () => {
    expect(difficultyText(createLevelWorld(levelByNumber(1)!, 'hard'))).toBe('Hard')
    expect(difficultyText(createLevelWorld(levelByNumber(1)!, 'beginner'))).toBe('Beginner')
  })
})
