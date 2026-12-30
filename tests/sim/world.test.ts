// Tests for the world state and its one-tick step function.
import { describe, it, expect } from 'vitest'
import { buildingStats, isComplete } from '../../src/sim/buildings.ts'
import { statsOf } from '../../src/sim/units.ts'
import { createWorld, step } from '../../src/sim/world.ts'

/** Builds a 64×64 world and advances it `ticks` times. */
const run = (seed: number, ticks: number) => {
  let w = createWorld({ seed, mapWidth: 64, mapHeight: 64 })
  for (let i = 0; i < ticks; i++) w = step(w)
  return w
}

describe('world', () => {
  it('starts at tick 0', () => {
    expect(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }).tick).toBe(0)
  })
  it('advances one tick without mutating the input', () => {
    const w0 = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    const w1 = step(w0)
    expect(w1.tick).toBe(1)
    expect(w0.tick).toBe(0)
  })
  it('is identical for the same seed after 1000 ticks', () => {
    expect(run(123, 1000)).toEqual(run(123, 1000))
  })
  it('carries random state between ticks', () => {
    expect(run(123, 10).rngState).not.toBe(run(123, 11).rngState)
  })
  it.each([15, 257, 32.5])('rejects map size %s', (size) => {
    expect(() => createWorld({ seed: 1, mapWidth: size, mapHeight: 64 })).toThrow(RangeError)
  })
  it('has 64×64 terrain', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(w.terrain.width).toBe(64)
    expect(w.terrain.height).toBe(64)
    expect(w.terrain.tiles.length).toBe(64 * 64)
  })
  it('gives player 0 the starting stock', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(w.players[0]!.stock).toEqual({ food: 200, wood: 200, stone: 150, gold: 100 })
  })
  it('starts nextId above every starting id', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    for (const u of w.units) expect(w.nextId).toBeGreaterThan(u.id)
    for (const b of w.buildings) expect(w.nextId).toBeGreaterThan(b.id)
  })
  it('the enemy starts with a town center and five workers', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(w.players).toHaveLength(2)
    const tc = w.buildings.find((b) => b.id === 7)!
    expect(tc).toMatchObject({ owner: 1, kind: 'townCenter', x: 54, y: 51, hp: 1600 })
    expect(isComplete(tc)).toBe(true)
    const enemy = w.units.filter((u) => u.owner === 1)
    expect(enemy.map((u) => u.id)).toEqual([8, 9, 10, 11, 12])
    expect(enemy.map((u) => [u.kind, u.x, u.y])).toEqual([53.5, 54.5, 55.5, 56.5, 57.5].map((x) => ['worker', x, 55.5]))
    expect(w.nextId).toBe(13)
    expect(w.opponents).toEqual([{ player: 1, difficulty: 'medium', wave: 0, nextAttackTick: 6000 }])
  })
  it('has no enemy on maps too small for one', () => {
    const w = createWorld({ seed: 1, mapWidth: 32, mapHeight: 32 })
    expect(w.buildings.map((b) => b.kind)).toEqual(['townCenter'])
    expect(w.units.some((u) => u.owner === 1)).toBe(false)
    expect(w.opponents).toEqual([])
  })
  it('units and buildings start at full hp', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    for (const u of w.units) expect(u.hp).toBe(statsOf(u.kind).hp)
    for (const b of w.buildings) expect(b.hp).toBe(buildingStats(b.kind).hp)
  })
})
