// Tests for upgrade effects: carrying, gathering speed, attack, armor and range.
import { describe, it, expect } from 'vitest'
import { damage } from '../../src/sim/combat.ts'
import type { ResearchId } from '../../src/sim/research.ts'
import { Tile } from '../../src/sim/terrain.ts'
import { gatherPercentBonus, towerStatsFor, unitStatsFor } from '../../src/sim/upgrades.ts'
import { statsOf, type Unit } from '../../src/sim/units.ts'
import { createWorld, step, type PlayerState, type World } from '../../src/sim/world.ts'

/** A 64×64 world with only the player's units, no computer opponent, and player 0's research set to `researched`. */
function newWorld(researched: ResearchId[] = []): World {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return { ...w, units: w.units.filter((u) => u.owner === 0), opponents: [], players: w.players.map((p, i) => (i === 0 ? { ...p, researched } : p)) }
}

const player = (researched: ResearchId[]): PlayerState => ({ stock: { food: 0, wood: 0, stone: 0, gold: 0 }, gatherPercent: 100, age: 2, researched, gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [] })

/** Sends worker 1 to the forest tile nearest it and reports its first delivered load and the ticks from starting work to delivering it. */
function firstLoad(w0: World): { amount: number; ticks: number } {
  const worker = w0.units.find((u) => u.id === 1)!
  let best = -1
  let bestD = Infinity
  w0.terrain.tiles.forEach((t, i) => {
    const d = ((i % 64) + 0.5 - worker.x) ** 2 + (Math.floor(i / 64) + 0.5 - worker.y) ** 2
    if (t === Tile.Forest && d < bestD) {
      best = i
      bestD = d
    }
  })
  let w = step(w0, [{ type: 'gather', player: 0, workerIds: [1], x: best % 64, y: Math.floor(best / 64) }])
  const wood = w0.players[0]!.stock.wood
  let ticks = 0
  for (let i = 0; i < 2000; i++) {
    w = step(w)
    const u = w.units.find((x) => x.id === 1)!
    if (u.task.type === 'gather' && u.task.phase === 'working') ticks++
    // This forest is beside the town center, so the load is delivered in the tick it fills.
    const gained = w.players[0]!.stock.wood - wood
    // The tick it reaches the tree only starts the work, so it isn't counted.
    if (gained > 0) return { amount: gained, ticks: ticks - 1 }
  }
  throw new Error('no load')
}

describe('upgrades', () => {
  it('Carrying Frames lets workers carry 15', () => {
    expect(firstLoad(newWorld()).amount).toBe(10)
    expect(firstLoad(newWorld(['carryingFrames'])).amount).toBe(15)
  })

  it('Keen Axes makes woodcutting 25% faster', () => {
    expect(firstLoad(newWorld()).ticks).toBe(80)
    expect(firstLoad(newWorld(['keenAxes'])).ticks).toBe(64)
  })

  it('Tempered Blades raises the attack of infantry already alive', () => {
    expect(unitStatsFor(player([]), 'spearman').attack).toBe(4)
    expect(unitStatsFor(player(['temperedBlades']), 'spearman').attack).toBe(6)
    // A spearman alive before the research hits harder after it, and keeps its hp.
    const w0 = newWorld()
    const spear: Unit = { id: 50, owner: 0, kind: 'spearman', x: 20.5, y: 20.5, path: [], task: { type: 'idle' }, carrying: null, hp: 30 }
    const before: World = { ...w0, units: [...w0.units, spear], players: w0.players.map((p, i) => (i === 0 ? { ...p, age: 1, stock: { food: 999, wood: 999, stone: 999, gold: 999 } } : p)) }
    const target = { class: 'infantry' as const, armor: 1 }
    const hitBefore = damage(unitStatsFor(before.players[0], 'spearman'), target)
    let w = before
    // A barracks to research at.
    w = { ...w, buildings: [...w.buildings, { id: 60, owner: 0, kind: 'barracks', x: 30, y: 30, progress: 500, queue: [], hp: 1100 }] }
    w = step(w, [{ type: 'research', player: 0, buildingId: 60, research: 'temperedBlades' }])
    for (let i = 0; i < 700; i++) w = step(w)
    expect(w.players[0]!.researched).toContain('temperedBlades')
    expect(damage(unitStatsFor(w.players[0], 'spearman'), target)).toBe(hitBefore + 2)
    expect(w.units.find((u) => u.id === 50)!.hp).toBe(30)
  })

  it('upgrades never touch the other player', () => {
    const w = newWorld(['temperedBlades'])
    expect(unitStatsFor(w.players[0], 'spearman').attack).toBe(6)
    expect(unitStatsFor(w.players[1], 'spearman').attack).toBe(4)
  })

  it('Seasoned Bowstaves and Watch Fires add range', () => {
    expect(unitStatsFor(player(['seasonedBowstaves']), 'archer').range).toBe(statsOf('archer').range + 1)
    expect(towerStatsFor(player(['watchFires']))).toMatchObject({ attack: 10, range: 8 })
    expect(towerStatsFor(player([]))).toMatchObject({ attack: 7, range: 7 })
  })

  it('Sieve Pans speeds gold and stone but not wood', () => {
    const p = player(['sievePans'])
    expect([gatherPercentBonus(p, 'gold'), gatherPercentBonus(p, 'stone'), gatherPercentBonus(p, 'wood')]).toEqual([25, 25, 0])
  })
})
