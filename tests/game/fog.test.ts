// Tests for fog of war: what the human side has explored and can see now.
import { describe, it, expect } from 'vitest'
import { canSee, createFog, hasExplored, shotShown, updateFog } from '../../src/game/fog.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld, type World } from '../../src/sim/world.ts'
import { resourceOfTile } from '../../src/sim/economy.ts'

const level1 = (): World => createLevelWorld(levelByNumber(1)!, 'medium')

describe('fog of war', () => {
  it('the start area is visible and explored', () => {
    const w = level1()
    const fog = createFog(w)
    for (const b of w.buildings.filter((x) => x.owner === 0)) expect(canSee(fog, b.x + 1, b.y + 1)).toBe(true)
    for (const u of w.units.filter((x) => x.owner === 0)) {
      expect(canSee(fog, u.x, u.y)).toBe(true)
      expect(hasExplored(fog, u.x, u.y)).toBe(true)
    }
  })

  it('far corners start unexplored', () => {
    const fog = createFog(level1())
    expect(hasExplored(fog, 39, 39)).toBe(false)
    expect(canSee(fog, 39, 39)).toBe(false)
    expect(canSee(fog, -1, 0)).toBe(false)
    expect(hasExplored(fog, 40, 0)).toBe(false)
  })

  it('explored stays explored after units leave', () => {
    const w = level1()
    const fog = createFog(w)
    const scout = w.units.find((u) => u.owner === 0)!
    const moved: World = { ...w, units: w.units.map((u) => (u.id === scout.id ? { ...u, x: 30.5, y: 30.5 } : u)) }
    expect(updateFog(fog, moved)).toBe(true)
    expect(canSee(fog, 30, 30)).toBe(true)
    const back: World = { ...moved, units: w.units }
    updateFog(fog, back)
    expect(canSee(fog, 30, 30)).toBe(false)
    expect(hasExplored(fog, 30, 30)).toBe(true)
  })

  it('allied units reveal too', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    const enemy = w.units.find((u) => u.owner === 1)!
    expect(canSee(createFog(w), enemy.x, enemy.y)).toBe(false)
    expect(canSee(createFog({ ...w, teams: [0, 0] }), enemy.x, enemy.y)).toBe(true)
  })

  it('clear skies reveals everything', () => {
    const w = level1()
    const cleared: World = { ...w, players: [{ ...w.players[0]!, cheats: ['clear-skies'] }, ...w.players.slice(1)] }
    const fog = createFog(w)
    expect(updateFog(fog, cleared)).toBe(true)
    expect(fog.clear).toBe(true)
    expect(canSee(fog, 39, 39) && hasExplored(fog, 0, 39)).toBe(true)
  })

  it('updateFog reports no change when nothing moved', () => {
    const w = level1()
    const fog = createFog(w)
    expect(updateFog(fog, w)).toBe(false)
  })

  it('buildings see 4 tiles, towers 8, town centres 12', async () => {
    const { buildingStats } = await import('../../src/sim/buildings.ts')
    expect(buildingStats('house').sight).toBe(4)
    expect(buildingStats('tower').sight).toBe(8)
    expect(buildingStats('townCenter').sight).toBe(12)
  })

  it('level 1 starts with some of every resource in sight', () => {
    const w = level1()
    const fog = createFog(w)
    const seen = new Set<string>()
    for (let y = 0; y < w.mapHeight; y++) for (let x = 0; x < w.mapWidth; x++) {
      const kind = resourceOfTile(w.terrain.tiles[y * w.mapWidth + x]!)
      if (kind && canSee(fog, x, y)) seen.add(kind)
    }
    expect([...seen].sort()).toEqual(['food', 'gold', 'stone', 'wood'])
  })

  it('an arrow from a hidden shooter is not shown', () => {
    const fog = createFog(level1())
    const home = { x: 9.5, y: 9.5 }
    const far = { x: 35.5, y: 35.5 }
    expect(shotShown(fog, { from: far, to: home })).toBe(false)
    expect(shotShown(fog, { from: home, to: far })).toBe(true)
  })
})
