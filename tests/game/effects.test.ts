// Tests for the battlefield effect rules: what happens, where, whether the human may see it, and what is on.
import { describe, it, expect } from 'vitest'
import { burning, effectsOn, fallen, hitsBetween, isMuddy, nextTier, SMOULDER_MS, smouldering, trailPoints, TrailPen, trailVisible, type Tier } from '../../src/game/effects.ts'
import { createFog, type Fog } from '../../src/game/fog.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { buildingStats } from '../../src/sim/buildings.ts'
import { groundField } from '../../src/render/ground/model.ts'
import { Tile, type Terrain } from '../../src/sim/terrain.ts'
import type { World } from '../../src/sim/world.ts'

/** Level 3: the human near the top left, an enemy camp far off at (38, 38) in the fog. */
const level3 = (): World => createLevelWorld(levelByNumber(3)!, 'medium')
/** `w` with unit `id`'s fields changed. */
const unitChanged = (w: World, id: number, change: Record<string, unknown>): World => ({ ...w, units: w.units.map((u) => (u.id === id ? { ...u, ...change } : u)) })
/** `w` with building `id`'s fields changed. */
const buildingChanged = (w: World, id: number, change: Record<string, unknown>): World => ({ ...w, buildings: w.buildings.map((b) => (b.id === id ? { ...b, ...change } : b)) })
/** `w` with an enemy copy of its first unit at tile centre (x, y). */
const withEnemy = (w: World, x: number, y: number): World => ({ ...w, units: [...w.units, { ...w.units[0]!, id: 999, owner: 1, x, y }] })
/** Marks tile (x, y) explored but not seen now. */
const explore = (fog: Fog, x: number, y: number): void => {
  fog.explored[y * fog.width + x] = 1
  fog.visible[y * fog.width + x] = 0
}

describe('hitsBetween', () => {
  it('hitsBetween reports a visible unit that lost hp, at its pixel position', () => {
    const before = level3()
    const fog = createFog(before)
    const u = before.units[0]!
    const after = unitChanged(before, u.id, { hp: u.hp - 3 })
    expect(hitsBetween(before, after, fog)).toEqual([{ x: u.x * 32, y: u.y * 32 }])
    expect(hitsBetween(before, before, fog)).toEqual([])
  })

  it('hitsBetween ignores a unit in the fog, even on an explored tile', () => {
    const before = withEnemy(level3(), 30.5, 30.5)
    const fog = createFog(before)
    explore(fog, 30, 30)
    const after = unitChanged(before, 999, { hp: 1 })
    expect(hitsBetween(before, after, fog)).toEqual([])
  })

  it('hitsBetween ignores a unit that died and was removed', () => {
    const before = level3()
    const fog = createFog(before)
    const after = { ...before, units: before.units.slice(1) }
    expect(hitsBetween(before, after, fog)).toEqual([])
  })

  it('hitsBetween reports a visible building that lost hp, at its centre', () => {
    const before = level3()
    const fog = createFog(before)
    const b = before.buildings.find((x) => x.kind === 'townCenter')!
    const size = buildingStats(b.kind).size
    const after = buildingChanged(before, b.id, { hp: b.hp - 10 })
    expect(hitsBetween(before, after, fog)).toEqual([{ x: (b.x + size / 2) * 32, y: (b.y + size / 2) * 32 }])
  })
})

describe('burning', () => {
  it('burning lists a visible complete building at 40% hp, not one at 60% or still under construction', () => {
    const w = level3()
    const fog = createFog(w)
    const town = w.buildings.find((b) => b.kind === 'townCenter')!
    const house = w.buildings.find((b) => b.kind === 'house')!
    const barracks = w.buildings.find((b) => b.kind === 'barracks')!
    const hpOf = (b: typeof town, share: number): number => Math.floor(buildingStats(b.kind).hp * share)
    let hurt = buildingChanged(w, town.id, { hp: hpOf(town, 0.4) })
    hurt = buildingChanged(hurt, house.id, { hp: hpOf(house, 0.6) })
    hurt = buildingChanged(hurt, barracks.id, { hp: hpOf(barracks, 0.4), progress: 0 })
    const size = buildingStats(town.kind).size
    expect(burning(hurt, fog)).toEqual([{ id: town.id, x: (town.x + size / 2) * 32, y: (town.y + size / 2) * 32, size }])
  })

  it('burning ignores an enemy building in the fog', () => {
    const w = level3()
    const fog = createFog(w)
    const camp = w.buildings.find((b) => b.owner === 1)!
    expect(burning(buildingChanged(w, camp.id, { hp: 1 }), fog)).toEqual([])
  })
})

describe('smouldering ruins', () => {
  const without = (w: World, id: number): World => ({ ...w, buildings: w.buildings.filter((b) => b.id !== id) })

  it('fallen lists a visible burning building that collapsed, to smoulder until now + SMOULDER_MS; not one that was not burning', () => {
    const w = level3()
    const fog = createFog(w)
    const town = w.buildings.find((b) => b.kind === 'townCenter')!
    const house = w.buildings.find((b) => b.kind === 'house')!
    let before = buildingChanged(w, town.id, { hp: 10 })
    before = buildingChanged(before, house.id, { hp: Math.floor(buildingStats(house.kind).hp * 0.6) })
    const after = without(without(before, town.id), house.id)
    const ruins = fallen(before, after, fog, 1000)
    expect(ruins.map((r) => r.id)).toEqual([town.id])
    expect(ruins[0]!.untilMs).toBe(1000 + SMOULDER_MS)
    const size = buildingStats(town.kind).size
    expect(smouldering(ruins, fog, 1000 + SMOULDER_MS - 1)).toEqual([{ id: town.id, x: (town.x + size / 2) * 32, y: (town.y + size / 2) * 32, size }])
    expect(smouldering(ruins, fog, 1000 + SMOULDER_MS)).toEqual([])
  })

  it('an enemy building collapsing in the fog leaves no ruin fire, and a ruin whose place is fogged again stops showing', () => {
    const w = level3()
    const fog = createFog(w)
    const camp = w.buildings.find((b) => b.owner === 1)!
    const before = buildingChanged(w, camp.id, { hp: 1 })
    expect(fallen(before, without(before, camp.id), fog, 0)).toEqual([])
    // Seen when it fell, then the human's scouts left.
    const size = buildingStats(camp.kind).size
    for (let y = camp.y; y < camp.y + size; y++) for (let x = camp.x; x < camp.x + size; x++) fog.visible[y * fog.width + x] = 1
    const ruins = fallen(before, without(before, camp.id), fog, 0)
    expect(ruins).toHaveLength(1)
    for (let y = camp.y; y < camp.y + size; y++) for (let x = camp.x; x < camp.x + size; x++) explore(fog, x, y)
    expect(smouldering(ruins, fog, 10)).toEqual([])
  })
})

describe('trails', () => {
  it('trailPoints spaces points 4 px apart and returns none for a move under 4 px', () => {
    expect(trailPoints({ x: 0, y: 0 }, { x: 3, y: 0 }, 4)).toEqual([])
    expect(trailPoints({ x: 0, y: 0 }, { x: 10, y: 0 }, 4)).toEqual([{ x: 4, y: 0 }, { x: 8, y: 0 }])
    expect(trailPoints({ x: 0, y: 0 }, { x: 0, y: 8 }, 4)).toEqual([{ x: 0, y: 4 }, { x: 0, y: 8 }])
  })

  it('trailVisible is false for an enemy in the fog', () => {
    const w = withEnemy(level3(), 30.5, 30.5)
    const fog = createFog(w)
    explore(fog, 30, 30)
    expect(trailVisible(w, fog, 1, 30.5, 30.5)).toBe(false)
    expect(trailVisible(w, fog, 0, 30.5, 30.5)).toBe(true) // the human's own units always leave tracks
    expect(trailVisible(w, undefined, 1, 30.5, 30.5)).toBe(true) // no fog at all
  })
})

describe('TrailPen', () => {
  it('prints 4 px apart along a walk and keeps the leftover, so a slow walker still prints', () => {
    const pen = new TrailPen()
    expect(pen.move(1, 0, 0, true)).toEqual([])
    expect(pen.move(1, 10, 0, true)).toEqual([{ x: 4, y: 0 }, { x: 8, y: 0 }])
    expect(pen.move(1, 11, 0, true)).toEqual([])
    expect(pen.move(1, 12, 0, true)).toEqual([{ x: 12, y: 0 }])
  })

  it('a unit that goes out of sight and is seen again far away leaves no trail across the fog', () => {
    const pen = new TrailPen()
    pen.move(1, 0, 0, true)
    expect(pen.move(1, 20, 0, false)).toEqual([])
    expect(pen.move(1, 40, 0, true)).toEqual([]) // seen again: starts afresh
    expect(pen.move(1, 44, 0, true)).toEqual([{ x: 44, y: 0 }])
  })

  it('a jump longer than 48 px in one step (unstacking, a teleport) leaves no trail', () => {
    const pen = new TrailPen()
    pen.move(1, 0, 0, true)
    expect(pen.move(1, 49, 0, true)).toEqual([])
    expect(pen.move(1, 53, 0, true)).toEqual([{ x: 53, y: 0 }])
  })

  it('keepOnly forgets units that are gone', () => {
    const pen = new TrailPen()
    pen.move(1, 0, 0, true)
    pen.keepOnly(new Set([2]))
    expect(pen.move(1, 8, 0, true)).toEqual([])
  })
})

describe('isMuddy', () => {
  it('isMuddy is true beside water and false 5 tiles inland', () => {
    const tiles = new Uint8Array(16 * 16).fill(Tile.Grass)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 3; x++) tiles[y * 16 + x] = Tile.Water
    const f = groundField({ width: 16, height: 16, tiles } as Terrain, 7)
    expect(isMuddy(f, 3.2 * 32, 8 * 32)).toBe(true)
    expect(isMuddy(f, 8.5 * 32, 8 * 32)).toBe(false)
  })
})

describe('frame-rate tiers', () => {
  const frames = (n: number, ms: number): number[] => new Array<number>(n).fill(ms)

  it('nextTier steps down one on slow frames and never steps up on fast ones', () => {
    expect(nextTier(0, frames(120, 50))).toBe(1)
    expect(nextTier(3, frames(120, 50))).toBe(4)
    expect(nextTier(4, frames(120, 50))).toBe(4)
    expect(nextTier(2, frames(120, 10))).toBe(2)
    expect(nextTier(0, frames(120, 40))).toBe(0) // at the line is not above it
    // The median decides: a few spikes don't.
    expect(nextTier(0, [...frames(100, 16), ...frames(20, 200)])).toBe(0)
  })

  it('a display capped at 30 frames a second (battery saver) is not a slow machine: the effects stay on', () => {
    expect(nextTier(0, frames(120, 1000 / 30))).toBe(0)
    expect(nextTier(0, [...frames(60, 33), ...frames(60, 34)])).toBe(0)
  })

  it('nextTier waits for 120 frames before judging', () => {
    expect(nextTier(0, frames(119, 100))).toBe(0)
    // Only the last 120 count.
    expect(nextTier(0, [...frames(500, 100), ...frames(120, 16)])).toBe(0)
  })
})

describe('effectsOn', () => {
  it('effectsOn is null under simple', () => {
    expect(effectsOn('simple', false, 0)).toBeNull()
    expect(effectsOn('simple', true, 4)).toBeNull()
  })

  it('reduced motion turns off mist, beams, glints and particles but keeps grading, tracks and fire glow', () => {
    expect(effectsOn('detailed', true, 0)).toEqual({ grading: true, bloom: true, mist: false, beams: false, glints: false, particles: 0, tracks: true, fireGlow: true })
  })

  it('each tier turns off exactly what the Tier comment says', () => {
    const all = { grading: true, bloom: true, mist: true, beams: true, glints: true, particles: 1, tracks: true, fireGlow: true }
    const expected: Record<Tier, typeof all> = {
      0: all,
      1: { ...all, bloom: false },
      2: { ...all, bloom: false, mist: false, beams: false },
      3: { ...all, bloom: false, mist: false, beams: false, grading: false },
      4: { ...all, bloom: false, mist: false, beams: false, grading: false, particles: 0.5 },
    }
    for (const tier of [0, 1, 2, 3, 4] as const) expect(effectsOn('detailed', false, tier), `tier ${tier}`).toEqual(expected[tier])
  })
})
