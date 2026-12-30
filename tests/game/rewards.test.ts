// Tests for rewards: the game record, star rules and medals.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { MEDALS, meets, recordOf, starsFor, type GameRecord } from '../../src/game/rewards.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import type { World } from '../../src/sim/world.ts'

/** A won level-4 record on medium that earns only the win star; `over` replaces fields. */
const record = (over: Partial<GameRecord> = {}): GameRecord => ({
  level: 4, difficulty: 'medium', won: true, ticks: 20000, gathered: 0, soldiersTrained: 0, unitsTrained: 0, lostUnits: 9, lostBuildings: 0, built: {}, cheated: false, ...over,
})
const level4 = levelByNumber(4)!

describe('rewards', () => {
  it('a loss earns no stars', () => {
    expect(starsFor(level4, record({ won: false, ticks: 100, lostUnits: 0 }))).toBe(0)
  })

  it('a win earns one star, plus one each for the time and the bonus', () => {
    expect(starsFor(level4, record())).toBe(1)
    expect(starsFor(level4, record({ ticks: 14399 }))).toBe(2)
    expect(starsFor(level4, record({ ticks: 14399, lostUnits: 5 }))).toBe(3)
    expect(starsFor(level4, record({ ticks: 14400, lostUnits: 5 }))).toBe(2) // under means strictly less
  })

  it('meets needs every field', () => {
    expect(meets(record(), {})).toBe(true)
    expect(meets(record({ built: { tower: 1 } }), { without: 'tower' })).toBe(false)
    expect(meets(record({ built: { tower: 0 } }), { without: 'tower' })).toBe(true)
    expect(meets(record(), { without: 'tower' })).toBe(true)
    expect(meets(record({ lostUnits: 0, gathered: 99 }), { lostUnitsAtMost: 0, gatheredAtLeast: 100 })).toBe(false)
    expect(meets(record({ lostUnits: 1, gathered: 100 }), { lostUnitsAtMost: 0, gatheredAtLeast: 100 })).toBe(false)
    expect(meets(record({ lostUnits: 0, gathered: 100 }), { lostUnitsAtMost: 0, gatheredAtLeast: 100 })).toBe(true)
    expect(meets(record({ soldiersTrained: 30, lostBuildings: 2 }), { soldiersAtLeast: 30, lostBuildingsAtMost: 2, underTicks: 20001 })).toBe(true)
  })

  it("recordOf reads player 0's counters", () => {
    const w0 = createLevelWorld(levelByNumber(1)!, 'hard')
    const me = w0.players[0]!
    const w: World = {
      ...w0,
      players: [
        { ...me, gathered: { food: 100, wood: 200, stone: 3, gold: 4 }, trained: { worker: 4, spearman: 3, archer: 2 }, lostUnits: 7, lostBuildings: 1, built: { house: 2 } },
        ...w0.players.slice(1),
      ],
      mission: { ...w0.mission!, outcome: 'won', endTick: 1234 },
    }
    expect(recordOf(w, 1, 'hard')).toEqual({
      level: 1, difficulty: 'hard', won: true, ticks: 1234, gathered: 307, soldiersTrained: 5, unitsTrained: 9, lostUnits: 7, lostBuildings: 1, built: { house: 2 }, cheated: false,
    })
  })

  it('medals follow difficulty', () => {
    expect(MEDALS).toEqual({ beginner: 'bronze', medium: 'silver', hard: 'gold' })
  })

  it('recordOf notes cheats', () => {
    const w0 = createLevelWorld(levelByNumber(1)!, 'medium')
    const w: World = { ...w0, players: [{ ...w0.players[0]!, cheats: ['timber'] }, ...w0.players.slice(1)] }
    expect(recordOf(w, 1, 'medium').cheated).toBe(true)
    expect(recordOf(w0, 1, 'medium').cheated).toBe(false)
  })
})
