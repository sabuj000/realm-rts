// Tests for missions: each goal type, losing, and how the outcome is settled.
import { describe, it, expect } from 'vitest'
import { buildingStats, type Building, type BuildingKind } from '../../src/sim/buildings.ts'
import { flagHolder, newMission, type Goal } from '../../src/sim/mission.ts'
import { statsOf, type Unit, type UnitKind } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A unit at full hp, standing still. */
const make = (id: number, owner: number, kind: UnitKind, x: number, y: number): Unit =>
  ({ id, owner, kind, x, y, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp })

/** A building of `kind`, finished unless `done` is false. */
const building = (id: number, owner: number, kind: BuildingKind, x: number, y: number, done = true): Building =>
  ({ id, owner, kind, x, y, progress: done ? buildingStats(kind).buildTicks : 0, queue: [], hp: buildingStats(kind).hp })

/** The seed-1 64×64 world with no computer opponent, playing `goal`. */
function playing(goal: Goal): World {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return { ...w, opponents: [], mission: newMission(goal), nextId: 200 }
}

/** `w` with a third player, allied to player 1, owning a town center. */
function withPlayer2(w: World): World {
  return { ...w, players: [...w.players, w.players[1]!], teams: [0, 1, 1], buildings: [...w.buildings, building(150, 2, 'townCenter', 30, 30)] }
}

/** Steps `w` `n` times with no commands. */
function run(w: World, n: number): World {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

const outcome = (w: World) => w.mission!.outcome
const without = (w: World, owner: number): World => ({ ...w, buildings: w.buildings.filter((b) => b.owner !== owner) })

describe('missions', () => {
  it('gather is met only when every resource reaches the amount', () => {
    const w = playing({ type: 'gather', amount: 200 })
    const set = (stone: number) => ({ ...w, players: w.players.map((p, i) => (i === 0 ? { ...p, gathered: { food: 200, wood: 200, gold: 200, stone } } : p)) })
    expect(outcome(step(set(199)))).toBe('playing')
    expect(outcome(step(set(200)))).toBe('won')
  })

  it('train needs the building finished, and workers do not count', () => {
    const w = playing({ type: 'train', building: 'barracks', count: 10 })
    const set = (trained: World['players'][number]['trained'], done: boolean) => ({
      ...w,
      buildings: [...w.buildings, building(150, 0, 'barracks', 20, 20, done)],
      players: w.players.map((p, i) => (i === 0 ? { ...p, trained } : p)),
    })
    expect(outcome(step(set({ spearman: 10 }, false)))).toBe('playing')
    expect(outcome(step(set({ spearman: 6, archer: 4 }, true)))).toBe('won')
    expect(outcome(step(set({ worker: 10, spearman: 9 }, true)))).toBe('playing')
  })

  it('survive waits for the last raid and its raiders', () => {
    const base = playing({ type: 'survive', raids: 2 })
    const w: World = {
      ...base,
      units: base.units.filter((u) => u.owner === 0),
      buildings: base.buildings.map((b) => (b.owner === 1 ? { ...b, kind: 'raiderCamp' as const, hp: 1800 } : b)),
      raids: { firstTick: 10, interval: 10, banditPercent: 100 },
    }
    expect(outcome(step({ ...w, tick: 14 }))).toBe('playing') // one raid sent
    expect(outcome(step({ ...w, tick: 19 }))).toBe('playing') // the second raid is due next tick, not yet sent
    expect(outcome(step({ ...w, tick: 20 }))).toBe('playing') // the second raid leaves, and its raiders live
    expect(outcome(step({ ...w, tick: 21 }))).toBe('won') // both sent, none alive
    expect(outcome(step(without(w, 1)))).toBe('won') // the camp is gone and no raider lives
  })

  it('destroy counts only the named owner', () => {
    const w = withPlayer2(playing({ type: 'destroy', kind: 'townCenter', owner: 1 }))
    expect(outcome(step(without(w, 2)))).toBe('playing')
    expect(outcome(step(without(w, 1)))).toBe('won')
  })

  it('age is met when the player reaches it', () => {
    const w = playing({ type: 'age', age: 1 })
    expect(outcome(step(w))).toBe('playing')
    expect(outcome(step({ ...w, players: w.players.map((p, i) => (i === 0 ? { ...p, age: 1 as const } : p)) }))).toBe('won')
  })

  it('escort wins when the caravan arrives and loses when it dies', () => {
    const w = playing({ type: 'escort', to: [40, 40, 4, 4] })
    const at = (x: number, y: number) => ({ ...w, units: [...w.units, make(150, 0, 'caravan', x, y)] })
    expect(outcome(step(at(30.5, 30.5)))).toBe('playing')
    expect(outcome(step(at(42.5, 43.5)))).toBe('won')
    expect(outcome(step(w))).toBe('lost')
  })

  it('hold needs every flag held for the whole time', () => {
    const flags = [[20, 20], [26, 20], [32, 20]] as const
    const w = playing({ type: 'hold', flags, radius: 3, ticks: 20 })
    const guards = flags.map(([x, y], i) => make(150 + i, 0, 'spearman', x + 0.5, y + 0.5))
    const held = { ...w, units: [...w.units, ...guards] }
    expect(flagHolder(held, flags[0], 3)).toBe(0)
    expect(outcome(run(held, 19))).toBe('playing')
    expect(outcome(run(held, 20))).toBe('won')

    const contested = { ...held, units: [...held.units, make(160, 1, 'spearman', 21.5, 20.5)] }
    expect(flagHolder(contested, flags[0], 3)).toBeNull()
    expect(step(contested).mission!.heldSince).toBeNull()

    const ten = run(held, 10)
    expect(ten.mission!.heldSince).not.toBeNull()
    expect(step({ ...ten, units: ten.units.filter((u) => u.id !== 152) }).mission!.heldSince).toBeNull()
  })

  it('defeat needs every listed player without buildings', () => {
    const w = withPlayer2(playing({ type: 'defeat', players: [1, 2] }))
    expect(outcome(step(without(w, 1)))).toBe('playing')
    expect(outcome(step(without(without(w, 1), 2)))).toBe('won')
  })

  it('losing every building loses', () => {
    expect(outcome(step(without(playing({ type: 'age', age: 1 }), 0)))).toBe('lost')
  })

  it('a win and a loss on the same tick is a win', () => {
    expect(outcome(step(without(without(playing({ type: 'defeat', players: [1] }), 0), 1)))).toBe('won')
  })

  it('the outcome never changes once set', () => {
    const won = step(without(playing({ type: 'defeat', players: [1] }), 1))
    expect(won.mission).toMatchObject({ outcome: 'won', endTick: 1 })
    const later = run(without(won, 0), 5)
    expect(later.mission).toMatchObject({ outcome: 'won', endTick: 1 })
  })

  it('free play has no mission', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    expect(w.mission).toBeNull()
    expect(step(w).mission).toBeNull()
  })
})
