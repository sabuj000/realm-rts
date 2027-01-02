// Tests for the goal text shown in menus, the briefing and the HUD.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import { goalHeadline, goalProgress } from '../../src/game/objectives.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld, type World } from '../../src/sim/world.ts'

const world = (n: number, d: 'medium' | 'hard' = 'medium') => createLevelWorld(levelByNumber(n)!, d)
const mine = (w: World, change: Partial<World['players'][number]>): World => ({ ...w, players: w.players.map((p, i) => (i === 0 ? { ...p, ...change } : p)) })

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

  it('gather progress counts what was gathered, not what is in store, and ticks off each resource at the amount', () => {
    const w = mine(world(1), { gathered: { food: 120, wood: 250, gold: 200, stone: 0 } })
    expect(goalProgress(w)).toBe('Gathered: Food\u00a0120/200 · Wood\u00a0250\u00a0✓ · Stone\u00a00/200 · Gold\u00a0200\u00a0✓')
  })

  it('train progress says whether the building stands', () => {
    expect(goalProgress(mine(world(2), { trained: { spearman: 3, worker: 4 } }))).toBe('Barracks: not yet · Soldiers trained 3/10')
  })

  it('survive progress counts raids and the time to the next', () => {
    expect(goalProgress(world(3))).toBe('Raids 0/5 · next in 5:00')
    const w = world(3)
    const due = { ...w, tick: w.raids.firstTick + 4 * w.raids.interval }
    expect(goalProgress(due)).toBe('Raids 4/5 · next in 0:00') // the last raid is due but not yet sent
    const late = { ...due, tick: due.tick + 1 }
    expect(goalProgress(late)).toBe('Raids 5/5 · defeat the last raiders')
  })

  it('destroy, age, escort and defeat progress', () => {
    expect(goalProgress(world(4))).toBe('Still standing: 1')
    expect(goalProgress(world(5))).toBe('Age: Settlement')
    expect(goalProgress(world(6))).toBe('Caravan: 150/150 hp')
    expect(goalProgress(world(9))).toBe('Enemy buildings left: 2')
  })

  it('hold progress counts flags, then counts down', () => {
    const w = world(7)
    expect(goalProgress(w)).toBe('Flags held 0/3')
    const held = { ...w, tick: 1300, mission: { ...w.mission!, heldSince: 100 } }
    expect(goalProgress(held)).toBe('All flags held · 2:00 to go')
  })

  it('free play has no progress', () => {
    expect(goalProgress(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }))).toBe('')
  })

  it('train goals read naturally', () => {
    expect(goalHeadline({ type: 'train', building: 'archeryRange', count: 5 })).toBe('Build an archery range and train 5 soldiers')
    expect(goalHeadline({ type: 'train', building: 'barracks', count: 5 })).toBe('Build a barracks and train 5 soldiers')
  })

  it('defeat goals count the enemies', () => {
    expect(goalHeadline({ type: 'defeat', players: [1] })).toBe('Defeat the enemy')
    expect(goalHeadline({ type: 'defeat', players: [1, 2] })).toBe('Defeat both enemies')
    expect(goalHeadline({ type: 'defeat', players: [1, 2, 3] })).toBe('Defeat all 3 enemies')
  })
})
