// Tests for the computer opponent's ages and research: how far each difficulty advances and that it never stalls.
import { describe, it, expect } from 'vitest'
import { economyCommands } from '../../src/sim/ai/economy.ts'
import { buildingStats, footprint, isComplete, withBuildingTiles, type Building, type BuildingKind } from '../../src/sim/buildings.ts'
import type { Difficulty } from '../../src/sim/difficulty.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = (difficulty: Difficulty = 'medium', seed = 1): World => createWorld({ seed, mapWidth: 64, mapHeight: 64, difficulty })

/** Runs `w` for `n` ticks, calling `each` after every tick. */
function run(w: World, n: number, each: (w: World) => void = () => {}): World {
  for (let i = 0; i < n; i++) {
    w = step(w)
    each(w)
  }
  return w
}

// These runs simulate 10 to 20 minutes of play each.
const LONG = 60_000

describe('AI ages', () => {
  it('a Medium AI reaches the Kingdom age within 10 minutes and researches Carrying Frames', () => {
    const w = run(newWorld('medium'), 12000)
    expect(w.players[1]!.age).toBeGreaterThanOrEqual(1)
    expect(w.players[1]!.researched).toContain('carryingFrames')
  }, LONG)

  it('a Beginner AI never goes past Kingdom and keeps building', () => {
    const w = run(newWorld('beginner'), 24000, (w) => {
      if (w.tick % 200 === 0) expect(w.players[1]!.age).toBeLessThanOrEqual(1)
    })
    expect(w.buildings.some((b) => b.owner === 1 && b.kind === 'stable' && isComplete(b))).toBe(true)
  }, LONG)

  it('a Hard AI reaches Empire and fields a siege ram within 20 minutes', () => {
    let ram = false
    const w = run(newWorld('hard'), 24000, (w) => {
      if (!ram && w.tick % 200 === 0) ram = w.units.some((u) => u.owner === 1 && u.kind === 'siegeRam')
    })
    expect(w.players[1]!.age).toBe(2)
    expect(ram).toBe(true)
  }, LONG)

  it('on other maps too, Medium reaches Kingdom in 10 minutes and Hard reaches Empire with a ram in 20', () => {
    // Real games are seeded from the clock, so one lucky map proves nothing.
    for (const seed of [2, 3, 4, 5]) {
      expect(run(newWorld('medium', seed), 12000).players[1]!.age, `medium seed ${seed}`).toBeGreaterThanOrEqual(1)
      let ram = false
      const w = run(newWorld('hard', seed), 24000, (w) => {
        if (!ram && w.tick % 200 === 0) ram = w.units.some((u) => u.owner === 1 && u.kind === 'siegeRam')
      })
      expect([w.players[1]!.age, ram], `hard seed ${seed}`).toEqual([2, true])
    }
  }, LONG * 2)

  it('a research whose building is gone waits for it to be rebuilt', () => {
    // Everything before Keen Axes is done except the lumber camp, which was destroyed.
    const w0 = newWorld()
    const done: [BuildingKind, number, number][] = [['house', 40, 40], ['house', 42, 40], ['house', 44, 40], ['barracks', 40, 43], ['farm', 44, 43], ['mine', 40, 47], ['archeryRange', 44, 47]]
    let w: World = {
      ...w0,
      players: w0.players.map((p, i) => (i === 1 ? { ...p, researched: ['carryingFrames'], stock: { food: 2000, wood: 2000, stone: 2000, gold: 2000 } } : p)),
    }
    done.forEach(([kind, x, y], i) => {
      const b: Building = { id: 200 + i, owner: 1, kind, x, y, progress: buildingStats(kind).buildTicks, queue: [], hp: buildingStats(kind).hp }
      w = { ...w, buildings: [...w.buildings, b], terrain: withBuildingTiles(w.terrain, footprint(b)) }
    })
    const commands = economyCommands(w, w.opponents[0]!)
    expect(commands.some((c) => c.type === 'build' && c.kind === 'lumberCamp')).toBe(true)
    expect(commands.some((c) => c.type === 'research')).toBe(false)
  })
})
