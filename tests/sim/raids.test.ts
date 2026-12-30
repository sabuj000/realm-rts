// Tests for raids: their size, their schedule, and where they march.
import { describe, it, expect } from 'vitest'
import { footprint } from '../../src/sim/buildings.ts'
import { nextRaidTick, raidSize, raidsSent } from '../../src/sim/raids.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/**
 * A 64×64 world on seed 1 set up like a raid level, jumped forward to `tick`:
 * the enemy's town center is swapped for a raider camp on the same tiles, and
 * there are no enemy workers and no computer opponent.
 */
const at = (tick: number): World => {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return {
    ...w,
    tick,
    units: w.units.filter((u) => u.owner === 0),
    buildings: w.buildings.map((b) => (b.owner === 1 ? { ...b, kind: 'raiderCamp' as const, hp: 1800 } : b)),
    opponents: [],
  }
}

/** The centre of a building of `kind`, in tiles. */
const centreOf = (w: World, kind: string) => {
  const r = footprint(w.buildings.find((b) => b.kind === kind)!)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

describe('raids', () => {
  it('raidSize grows and is capped at 12', () => {
    expect(raidSize(0)).toEqual({ spearman: 1 })
    expect(raidSize(3)).toEqual({ spearman: 4, archer: 1, cavalry: 1 })
    expect(raidSize(4)).toEqual({ spearman: 5, archer: 2, cavalry: 1 })
    expect(raidSize(6)).toEqual({ spearman: 7, archer: 3, cavalry: 2 })
    // Raid 7 would be 8 + 3 + 2 = 13: one cavalry goes.
    expect(raidSize(7)).toEqual({ spearman: 8, archer: 3, cavalry: 1 })
    // Raid 20 would be 21 + 10 + 6: all cavalry and archers go, and spearmen stop at 12.
    expect(raidSize(20)).toEqual({ spearman: 12 })
    for (let k = 0; k < 40; k++) {
      expect(Object.values(raidSize(k)).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(12)
    }
  })

  it('the first raid appears at tick 6000 and walks toward the town center', () => {
    const before = step(at(5999))
    expect(before.units.filter((u) => u.owner === 1)).toHaveLength(0)
    let w = step(before)
    const raiders = w.units.filter((u) => u.owner === 1)
    expect(raiders).toHaveLength(1)
    expect(raiders[0]!.kind).toBe('spearman')
    expect(raiders[0]!.task.type).toBe('attackMove')
    const tc = centreOf(w, 'townCenter')
    const gap = (x: number, y: number) => (x - tc.x) ** 2 + (y - tc.y) ** 2
    const start = gap(raiders[0]!.x, raiders[0]!.y)
    for (let i = 0; i < 200; i++) w = step(w)
    const later = w.units.find((u) => u.id === raiders[0]!.id)!
    expect(gap(later.x, later.y)).toBeLessThan(start)
  })

  it('the second raid comes one interval later with two spearmen', () => {
    const w = step(at(6000 + 3600))
    expect(w.units.filter((u) => u.owner === 1).map((u) => u.kind)).toEqual(['spearman', 'spearman'])
  })

  it('no raids come once the camp is destroyed', () => {
    const w0 = at(6000)
    const w = step({ ...w0, buildings: w0.buildings.filter((b) => b.kind !== 'raiderCamp') })
    expect(w.units.filter((u) => u.owner === 1)).toHaveLength(0)
    expect(nextRaidTick(w)).toBeNull()
  })

  it('raiders head for the nearest building when the town center is gone', () => {
    const w0 = at(6000)
    const house = { id: 99, owner: 0, kind: 'house' as const, x: 40, y: 40, progress: 0, queue: [], hp: 500 }
    const w = step({ ...w0, buildings: [...w0.buildings.filter((b) => b.kind !== 'townCenter'), house] })
    const raider = w.units.find((u) => u.owner === 1)!
    expect(raider.task).toMatchObject({ type: 'attackMove' })
    const goal = (raider.task as { goal: { x: number; y: number } }).goal
    expect(Math.abs(goal.x - 41) + Math.abs(goal.y - 41)).toBeLessThanOrEqual(3)
  })

  it('nextRaidTick counts down', () => {
    expect(nextRaidTick(at(0))).toBe(6000)
    expect(nextRaidTick(at(6000))).toBe(6000)
    expect(nextRaidTick(at(6001))).toBe(9600)
    expect(nextRaidTick(at(9600 + 3600 + 5))).toBe(6000 + 3 * 3600)
  })

  it('the first raid follows the difficulty', () => {
    const camp = (difficulty: 'beginner' | 'hard') => {
      const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64, difficulty })
      return { ...w, buildings: w.buildings.map((b) => (b.owner === 1 ? { ...b, kind: 'raiderCamp' as const, hp: 1800 } : b)) }
    }
    expect(nextRaidTick(camp('hard'))).toBe(3600)
    expect(nextRaidTick(camp('beginner'))).toBe(9600)
  })

  it('raidsSent counts raids due before this tick', () => {
    const w = { ...at(0), raids: { firstTick: 100, interval: 50, banditPercent: 100 } }
    // A raid due on a tick has left once the world has moved past that tick.
    expect([100, 101, 150, 151].map((tick) => raidsSent({ ...w, tick }))).toEqual([0, 1, 1, 2])
  })

  it('raid size scales with bandit strength', () => {
    const total = (k: number, percent?: number) => Object.values(raidSize(k, percent)).reduce((a, b) => a + (b ?? 0), 0)
    for (let k = 0; k <= 6; k++) {
      expect(raidSize(k, 100)).toEqual(raidSize(k))
      expect(total(k, 60)).toBeGreaterThanOrEqual(1)
      expect(total(k, 150)).toBeLessThanOrEqual(12)
    }
    expect(total(2, 150)).toBeGreaterThan(total(2, 100))
    expect(total(2, 100)).toBeGreaterThan(total(2, 60))
  })
})
