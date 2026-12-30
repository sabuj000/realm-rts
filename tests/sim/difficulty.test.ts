// Tests for difficulty settings and how they change the enemy's start and gathering.
import { describe, it, expect } from 'vitest'
import { DIFFICULTIES, isDifficulty, settingsOf, type Difficulty } from '../../src/sim/difficulty.ts'
import { STARTING_STOCK } from '../../src/sim/economy.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = (difficulty: Difficulty) => createWorld({ seed: 1, mapWidth: 64, mapHeight: 64, difficulty })

describe('difficulty', () => {
  it('settingsOf matches the difficulty table', () => {
    expect(DIFFICULTIES).toEqual(['beginner', 'medium', 'hard'])
    expect(settingsOf('beginner')).toEqual({
      banditPercent: 60, maxAge: 1, startStockPercent: 70, gatherPercent: 80, firstAttackTick: 9600, counterPercent: 0, retreatPercent: null, hints: 'always', waveSize: [3, 1], waveInterval: 3600,
    })
    expect(settingsOf('medium')).toEqual({
      banditPercent: 100, maxAge: 2, startStockPercent: 100, gatherPercent: 100, firstAttackTick: 6000, counterPercent: 50, retreatPercent: null, hints: 'onRequest', waveSize: [5, 2], waveInterval: 3000,
    })
    expect(settingsOf('hard')).toEqual({
      banditPercent: 150, maxAge: 2, startStockPercent: 130, gatherPercent: 120, firstAttackTick: 3600, counterPercent: 100, retreatPercent: 30, hints: 'never', waveSize: [6, 3], waveInterval: 2400,
    })
  })

  it('isDifficulty accepts the three names only', () => {
    expect(isDifficulty('hard')).toBe(true)
    for (const v of ['Hard', '', 3, undefined]) expect(isDifficulty(v)).toBe(false)
  })

  it("the enemy's starting stock follows the difficulty", () => {
    expect(newWorld('beginner').players[1]!.stock.food).toBe(140)
    expect(newWorld('medium').players[1]!.stock.food).toBe(200)
    expect(newWorld('hard').players[1]!.stock.food).toBe(260)
    for (const d of DIFFICULTIES) expect(newWorld(d).players[0]!.stock).toEqual(STARTING_STOCK)
  })

  it("the enemy's gathering rate scales each delivery", () => {
    /** Wood gained by `player` when its worker beside its town center drops a load of 10. */
    const gain = (d: Difficulty, player: number) => {
      const w0: World = { ...newWorld(d), opponents: [] }
      const tc = w0.buildings.find((b) => b.owner === player && b.kind === 'townCenter')!
      const worker = w0.units.find((u) => u.owner === player)!
      const loaded: World = {
        ...w0,
        units: w0.units.map((u) => (u.id === worker.id ? { ...u, x: tc.x - 0.5, y: tc.y + 0.5, carrying: { kind: 'wood' as const, amount: 10 } } : u)),
      }
      let w = step(loaded, [{ type: 'construct', player, buildingId: tc.id, workerIds: [worker.id] }])
      for (let i = 0; i < 5; i++) w = step(w)
      return w.players[player]!.stock.wood - loaded.players[player]!.stock.wood
    }
    expect(gain('beginner', 1)).toBe(8)
    expect(gain('medium', 1)).toBe(10)
    expect(gain('hard', 1)).toBe(12)
    for (const d of DIFFICULTIES) expect(gain(d, 0)).toBe(10)
  })
})
