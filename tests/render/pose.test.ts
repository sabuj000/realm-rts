// Tests for pose.ts: which frame of which sheet each unit, resource and building shows.
import { describe, it, expect } from 'vitest'
import { buildingStage, facingOf, fallbackGraphics, footprintVisible, isBandit, poseFrame, resourceFrame, spriteVisible, stumpsAfter, unitPose } from '../../src/render/pose.ts'
import { createFog } from '../../src/game/fog.ts'
import { buildingStats, type Building } from '../../src/sim/buildings.ts'
import { TILE_AMOUNT } from '../../src/sim/economy.ts'
import { Tile, type Terrain } from '../../src/sim/terrain.ts'
import type { Unit } from '../../src/sim/units.ts'
import { createWorld, type World } from '../../src/sim/world.ts'

const world: World = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
const unit = (over: Partial<Unit> = {}): Unit => ({ id: 1, owner: 0, kind: 'worker', x: 10.5, y: 10.5, path: [], task: { type: 'idle' }, carrying: null, hp: 25, ...over })
const gathering = (kind: 'wood' | 'stone' | 'gold' | 'food', fromFarm = false, target = { x: 11, y: 10 }): Unit =>
  unit({ task: { type: 'gather', kind, fromFarm, target, phase: 'working', timer: 0 } })

describe('facing', () => {
  it('faces the way a unit moves', () => {
    expect(facingOf(0, 1, 4)).toBe(0)
    expect(facingOf(-1, 1, 0)).toBe(1)
    expect(facingOf(-1, 0, 0)).toBe(2)
    expect(facingOf(-1, -1, 0)).toBe(3)
    expect(facingOf(0, -1, 0)).toBe(4)
    expect(facingOf(1, -1, 0)).toBe(5)
    expect(facingOf(1, 0, 0)).toBe(6)
    expect(facingOf(1, 1, 0)).toBe(7)
    expect(facingOf(0, 0, 5)).toBe(5)
  })
})

describe('unit pose', () => {
  it('walks while moving, and carries when a worker walks loaded', () => {
    const before = unit()
    expect(unitPose(before, unit({ x: 10.6 }), world)).toEqual({ pose: 'walk', facing: 6 })
    expect(unitPose(before, unit({ y: 10.6, carrying: { kind: 'wood', amount: 5 } }), world)).toEqual({ pose: 'carry', facing: 0 })
    expect(unitPose(before, unit({ kind: 'spearman', y: 10.6, carrying: null }), world).pose).toBe('walk')
  })

  it('works at a resource with the right tool, facing it', () => {
    expect(unitPose(undefined, gathering('wood'), world)).toEqual({ pose: 'work-wood', facing: 6 })
    expect(unitPose(undefined, gathering('stone'), world).pose).toBe('work-mine')
    expect(unitPose(undefined, gathering('gold'), world).pose).toBe('work-mine')
    expect(unitPose(undefined, gathering('food'), world).pose).toBe('work-berries')
    expect(unitPose(undefined, gathering('food', true), world).pose).toBe('work-farm')
  })

  it('hammers at a building site, attacks a target, heals, and idles otherwise', () => {
    const site: Building = { id: 50, owner: 0, kind: 'house', x: 8, y: 10, progress: 0, queue: [], hp: 10 }
    const w = { ...world, buildings: [...world.buildings, site] }
    expect(unitPose(undefined, unit({ task: { type: 'build', buildingId: 50 } }), w)).toEqual({ pose: 'work-build', facing: 2 })
    const enemy = unit({ id: 60, owner: 1, kind: 'spearman', x: 10.5, y: 8.5 })
    const w2 = { ...world, units: [...world.units, enemy] }
    expect(unitPose(undefined, unit({ kind: 'swordsman', task: { type: 'attack', target: { kind: 'unit', id: 60 }, chaseTile: null, repathIn: 0 } }), w2)).toEqual({ pose: 'attack', facing: 4 })
    expect(unitPose(undefined, unit({ kind: 'healer', cooldown: 5 }), world).pose).toBe('attack')
    expect(unitPose(undefined, unit({ kind: 'healer' }), world)).toEqual({ pose: 'idle', facing: null })
    expect(unitPose(undefined, unit(), world)).toEqual({ pose: 'idle', facing: null })
  })

  it('times the attack so the hit frame shows right after a strike', () => {
    const u = (cooldown: number) => unit({ kind: 'spearman', cooldown })
    expect(poseFrame('attack', u(0), 0)).toBe(0)
    expect(poseFrame('attack', u(20), 0)).toBe(0)
    expect(poseFrame('attack', u(10), 0)).toBe(1)
    expect(poseFrame('attack', u(3), 0)).toBe(2)
    expect(poseFrame('attack', u(38), 0)).toBe(3)
  })

  it('cycles walk frames every 150 ms, offset per unit', () => {
    const u = unit({ id: 4 })
    expect((poseFrame('walk', u, 150) - poseFrame('walk', u, 0) + 4) % 4).toBe(1)
    expect(poseFrame('walk', u, 0)).not.toBe(poseFrame('walk', unit({ id: 5 }), 0))
    expect(poseFrame('idle', u, 999)).toBe(0)
  })

  it('treats raiders as bandits, not the human, a computer opponent or an ally', () => {
    expect(isBandit(world, 0)).toBe(false)
    for (const o of world.opponents) expect(isBandit(world, o.player)).toBe(false)
    expect(isBandit({ ...world, opponents: [], teams: [0, 1] }, 1)).toBe(true)
    expect(isBandit({ ...world, opponents: [], teams: [0, 0] }, 1)).toBe(false)
  })
})

describe('resources and buildings', () => {
  /** A 4×1 world of the given tiles, with `taken` amounts. */
  const strip = (tiles: number[], taken: [number, number][] = []): World =>
    ({ ...world, mapWidth: tiles.length, mapHeight: 1, terrain: { width: tiles.length, height: 1, tiles: Uint8Array.from(tiles) }, taken: new Map(taken) })

  it('shrinks deposits and bushes as they are used', () => {
    const s = TILE_AMOUNT.stone
    const frame = (taken: number) => resourceFrame(Tile.Stone, 0, strip([Tile.Stone], [[0, taken]]), 0, 0)
    expect(frame(0)).toBe('stone/0')
    expect(frame(Math.ceil(s / 3))).toBe('stone/1')
    expect(frame(Math.ceil((2 * s) / 3))).toBe('stone/2')
    const b = TILE_AMOUNT.berries
    const bush = (taken: number) => resourceFrame(Tile.Berries, 0, strip([Tile.Berries], [[0, taken]]), 0, 0)
    expect([bush(0), bush(Math.ceil(b / 3)), bush(b - 1)]).toEqual(['berries/full', 'berries/half', 'berries/bare'])
    expect(resourceFrame(Tile.Gold, 0, strip([Tile.Gold]), 0, 0)).toBe('gold/0')
  })

  it('gives each forest tile the same tree every time, and nothing on bare ground', () => {
    const w = strip([Tile.Forest, Tile.Forest, Tile.Grass, Tile.Water])
    const trees = Array.from({ length: 40 }, (_, x) => resourceFrame(Tile.Forest, x, w, x, 7))
    for (const t of trees) expect(t).toMatch(/^tree\/(oak|pine)\/[0-2]$/)
    expect(new Set(trees).size).toBeGreaterThan(2)
    expect(resourceFrame(Tile.Forest, 0, w, 3, 9)).toBe(resourceFrame(Tile.Forest, 0, w, 3, 9))
    for (const t of [Tile.Grass, Tile.Water, Tile.Building]) expect(resourceFrame(t, 2, w, 2, 0)).toBeNull()
  })

  it('shows construction until complete, then the farm thins with its food', () => {
    const farm = (over: Partial<Building>): Building => ({ id: 9, owner: 0, kind: 'farm', x: 0, y: 0, progress: buildingStats('farm').buildTicks, queue: [], hp: 100, ...over })
    const full = buildingStats('farm').food
    expect(buildingStage(farm({ progress: 0 }))).toBe('construct')
    expect(buildingStage(farm({ food: full }))).toBe('built')
    expect(buildingStage(farm({ food: Math.ceil((2 * full) / 3) - 1 }))).toBe('built-half')
    expect(buildingStage(farm({ food: Math.floor(full / 3) - 1 }))).toBe('built-low')
    expect(buildingStage({ ...farm({}), kind: 'house', food: undefined })).toBe('built')
  })

  it('remembers a stump where a forest tile turned to grass, until something is built there', () => {
    const t = (tiles: number[]): Terrain => ({ width: tiles.length, height: 1, tiles: Uint8Array.from(tiles) })
    const once = stumpsAfter(t([Tile.Forest, Tile.Forest]), t([Tile.Grass, Tile.Forest]), new Set())
    expect([...once]).toEqual([0])
    expect([...stumpsAfter(t([Tile.Grass, Tile.Forest]), t([Tile.Grass, Tile.Forest]), once)]).toEqual([0])
    expect([...stumpsAfter(t([Tile.Grass, Tile.Forest]), t([Tile.Building, Tile.Forest]), once)]).toEqual([])
  })

  it('falls back to simple graphics when the sheets failed to load', () => {
    expect(fallbackGraphics('detailed', true)).toBe('simple')
    expect(fallbackGraphics('detailed', false)).toBe('detailed')
    expect(fallbackGraphics('simple', false)).toBe('simple')
  })

  it('falls back to simple graphics where the renderer cannot tint (no WebGL), since team colours would vanish', () => {
    expect(fallbackGraphics('detailed', false, false)).toBe('simple')
    expect(fallbackGraphics('detailed', false, true)).toBe('detailed')
  })
})

describe('visibility', () => {
  it('shows other teams only where the player sees now', () => {
    const fog = createFog(world)
    fog.visible.fill(0)
    fog.explored.fill(0)
    const at = (x: number, y: number) => y * world.mapWidth + x
    fog.visible[at(20, 20)] = 1
    fog.explored[at(20, 20)] = 1
    fog.explored[at(30, 30)] = 1
    const enemy = world.teams.findIndex((t) => t !== world.teams[0])
    expect(spriteVisible(world, fog, 0, 50.5, 50.5)).toBe(true)
    expect(spriteVisible(world, fog, enemy, 20.5, 20.5)).toBe(true)
    expect(spriteVisible(world, fog, enemy, 30.5, 30.5)).toBe(false)
    expect(spriteVisible(world, fog, enemy, 50.5, 50.5)).toBe(false)
    expect(spriteVisible(world, undefined, enemy, 50.5, 50.5)).toBe(true)
  })
  it('shows an enemy building when any tile of its footprint is seen', () => {
    const fog = createFog(world)
    fog.visible.fill(0)
    const enemy = world.teams.findIndex((t) => t !== world.teams[0])
    const rect = { x: 30, y: 30, w: 3, h: 3 }
    expect(footprintVisible(world, fog, enemy, rect)).toBe(false)
    fog.visible[32 * world.mapWidth + 30] = 1 // the near-left corner only
    expect(footprintVisible(world, fog, enemy, rect)).toBe(true)
    expect(footprintVisible(world, undefined, enemy, rect)).toBe(true)
    fog.visible.fill(0)
    expect(footprintVisible(world, fog, 0, rect)).toBe(true)
  })
})
