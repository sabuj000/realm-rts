// Tests for ages and research: the data, what each age unlocks, and the research queue.
import { describe, it, expect } from 'vitest'
import { buildingStats, footprint, placementProblem, withBuildingTiles, type Building, type BuildingKind } from '../../src/sim/buildings.ts'
import { AGE_NAMES, RESEARCH_IDS, researchProblem, researchStats, type Age } from '../../src/sim/research.ts'
import type { Unit } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const RICH = { food: 5000, wood: 5000, stone: 5000, gold: 5000 }

/** A 64×64 world with only the player's units, no computer opponent, and the player at `age` with plenty of stock. */
function newWorld(age: Age = 0): World {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return {
    ...w,
    units: w.units.filter((u) => u.owner === 0),
    opponents: [],
    players: w.players.map((p, i) => (i === 0 ? { ...p, age, stock: RICH } : p)),
  }
}

/** `w` with a complete player-0 building of `kind` at (x, y), given id `id`. */
function withBuilding(w: World, kind: BuildingKind, x: number, y: number, id: number): World {
  const b: Building = { id, owner: 0, kind, x, y, progress: buildingStats(kind).buildTicks, queue: [], hp: buildingStats(kind).hp }
  return { ...w, buildings: [...w.buildings, b], terrain: withBuildingTiles(w.terrain, footprint(b)) }
}

const run = (w: World, n: number): World => {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

const research = (buildingId: number, id: (typeof RESEARCH_IDS)[number]) => ({ type: 'research' as const, player: 0, buildingId, research: id })

describe('research', () => {
  it('research.json matches the table', () => {
    expect(RESEARCH_IDS).toEqual([
      'kingdomAge', 'empireAge', 'carryingFrames', 'keenAxes', 'sievePans', 'temperedBlades', 'seasonedBowstaves', 'ridingDrills', 'plateShields', 'watchFires',
    ])
    expect(researchStats('kingdomAge')).toEqual({
      name: 'Advance to the Kingdom age', at: 'townCenter', age: 0, cost: { food: 500, gold: 200 }, researchTicks: 1800, advancesTo: 1, effects: [],
    })
    expect(researchStats('watchFires').effects).toEqual([{ stat: 'attack', add: 3, building: 'tower' }, { stat: 'range', add: 1, building: 'tower' }])
    expect(AGE_NAMES).toEqual(['Settlement', 'Kingdom', 'Empire'])
  })

  it('buildings and units unlock by age', () => {
    expect(placementProblem(newWorld(0), 0, 'stable', 20, 20)).toBe('age')
    expect(placementProblem(newWorld(1), 0, 'stable', 20, 20)).toBeNull()
    expect(placementProblem(newWorld(1), 0, 'workshop', 20, 20)).toBe('age')
    expect(placementProblem(newWorld(2), 0, 'workshop', 20, 20)).toBeNull()
    for (const [age, queued] of [[0, 0], [1, 1]] as const) {
      const w = step(withBuilding(newWorld(age), 'barracks', 20, 20, 50), [{ type: 'train', player: 0, buildingId: 50, kind: 'swordsman' }])
      expect(w.buildings.find((b) => b.id === 50)!.queue).toHaveLength(queued)
    }
  })

  it('advancing to Kingdom costs food 500 and gold 200 and takes 1800 ticks', () => {
    const w0 = newWorld()
    let w = step(w0, [research(6, 'kingdomAge')])
    expect(w.players[0]!.stock).toEqual({ ...RICH, food: 4500, gold: 4800 })
    w = run(w, 1798)
    expect(w.players[0]!.age).toBe(0)
    w = run(w, 1)
    expect(w.players[0]!.age).toBe(1)
    expect(w.players[0]!.researched).toEqual(['kingdomAge'])
  })

  it("the same research can't be queued twice or out of order", () => {
    const queued = step(newWorld(), [research(6, 'kingdomAge')])
    expect(researchProblem(queued, 0, 6, 'kingdomAge')).toBe('queued')
    const again = step(queued, [research(6, 'kingdomAge')])
    expect(again.players[0]!.stock).toEqual(queued.players[0]!.stock)
    expect(again.buildings.find((b) => b.id === 6)!.queue).toHaveLength(1)

    expect(researchProblem(newWorld(), 0, 6, 'empireAge')).toBe('age')
    expect(step(newWorld(), [research(6, 'empireAge')]).players[0]!.stock).toEqual(RICH)
    expect(researchProblem(queued, 0, 6, 'empireAge')).toBe('age') // still Settlement while advancing

    const done = run(step(newWorld(), [research(6, 'carryingFrames')]), 400)
    expect(done.players[0]!.researched).toEqual(['carryingFrames'])
    expect(researchProblem(done, 0, 6, 'carryingFrames')).toBe('done')
    expect(researchProblem(newWorld(), 0, 6, 'keenAxes')).toBe('building')
  })

  it('cancelling a research refunds it in full, and it can be queued again', () => {
    const queued = step(newWorld(), [research(6, 'carryingFrames')])
    const cancelled = step(queued, [{ type: 'cancelTrain', player: 0, buildingId: 6, index: 0 }])
    expect(cancelled.players[0]!.stock).toEqual(RICH)
    expect(researchProblem(cancelled, 0, 6, 'carryingFrames')).toBeNull()
  })

  it('a research lost with its building can be started again', () => {
    const w0 = withBuilding(newWorld(), 'lumberCamp', 20, 20, 50)
    const queued = step(w0, [research(50, 'keenAxes')])
    const lost: World = { ...queued, buildings: queued.buildings.filter((b) => b.id !== 50) }
    const rebuilt = withBuilding(lost, 'lumberCamp', 30, 20, 51)
    expect(researchProblem(rebuilt, 0, 51, 'keenAxes')).toBeNull()
    expect(rebuilt.players[0]!.stock).toEqual({ ...RICH, food: 4900, wood: 4950 })
  })

  it("research isn't held up by the population cap", () => {
    const w0 = newWorld()
    const tc = w0.buildings.find((b) => b.id === 6)!
    // Five workers already fill the town center's cap of 5.
    expect(w0.units).toHaveLength(5)
    const w = run(step(w0, [research(tc.id, 'carryingFrames')]), 400)
    expect(w.players[0]!.researched).toEqual(['carryingFrames'])
  })

  it('a research behind a unit that is held up still finishes', () => {
    // A barracks ringed by idle workers: its spearman can't appear (and the population is over the cap too).
    let w = withBuilding(newWorld(1), 'barracks', 20, 20, 50)
    const ring: Unit[] = []
    for (let y = 19; y <= 23; y++) {
      for (let x = 19; x <= 23; x++) {
        if (x >= 20 && x <= 22 && y >= 20 && y <= 22) continue
        ring.push({ id: 100 + ring.length, owner: 0, kind: 'worker', x: x + 0.5, y: y + 0.5, path: [], task: { type: 'idle' }, carrying: null, hp: 25 })
      }
    }
    w = {
      ...w,
      units: ring,
      nextId: 200,
      buildings: w.buildings.map((b) => (b.id === 50 ? { ...b, queue: [{ kind: 'spearman' as const, ticksLeft: 0 }, { research: 'temperedBlades' as const, ticksLeft: 700 }] } : b)),
    }
    w = run(w, 700)
    expect(w.players[0]!.researched).toEqual(['temperedBlades'])
    expect(w.buildings.find((b) => b.id === 50)!.queue).toEqual([{ kind: 'spearman', ticksLeft: 0 }])
  })
})
