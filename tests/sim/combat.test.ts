// Tests for combat: damage, attacking, chasing, simultaneous strikes and death.
import { describe, it, expect } from 'vitest'
import { buildingStats, populationCap, type Building } from '../../src/sim/buildings.ts'
import { canAttack, damage } from '../../src/sim/combat.ts'
import type { Command } from '../../src/sim/commands.ts'
import { Tile, type Terrain } from '../../src/sim/terrain.ts'
import { statsOf, type Unit, type UnitKind } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A unit at full hp, standing still. */
const make = (id: number, owner: number, kind: UnitKind, x: number, y: number, hp = statsOf(kind).hp): Unit =>
  ({ id, owner, kind, x, y, path: [], task: { type: 'idle' }, carrying: null, hp })

/** The seed-1 64×64 world with only `units` on it (ids must be sorted) and, optionally, other terrain. */
function arena(units: Unit[], terrain?: Terrain): World {
  const w0 = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  const w: World = { ...w0, units, nextId: 100, opponents: [] }
  return terrain ? { ...w, terrain, buildings: [] } : w
}

/** All grass. */
function openGrass(): Terrain {
  return { width: 64, height: 64, tiles: new Uint8Array(64 * 64) }
}

/** A complete tower for `owner` at (x, y), or an unfinished one. */
function tower(id: number, owner: number, x: number, y: number, complete = true): Building {
  return { id, owner, kind: 'tower', x, y, progress: complete ? buildingStats('tower').buildTicks : 0, queue: [], hp: buildingStats('tower').hp }
}

/** All grass, with a column of water at x = 8 splitting the map in two. */
function splitByWater(): Terrain {
  const tiles = new Uint8Array(64 * 64)
  for (let y = 0; y < 64; y++) tiles[y * 64 + 8] = Tile.Water
  return { width: 64, height: 64, tiles }
}

const attack = (player: number, unitIds: number[], kind: 'unit' | 'building', id: number): Command =>
  ({ type: 'attack', player, unitIds, target: { kind, id } })
const unit = (w: World, id: number) => w.units.find((u) => u.id === id)

function run(w: World, n: number): World {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

describe('combat', () => {
  it('damage uses attack, bonus and armor, with a minimum of 1', () => {
    expect(damage(statsOf('spearman'), { class: 'cavalry', armor: 2 })).toBe(12)
    expect(damage(statsOf('archer'), { class: 'infantry', armor: 2 })).toBe(7)
    expect(damage(statsOf('worker'), { class: 'building', armor: 4 })).toBe(1)
    expect(damage({ attack: buildingStats('tower').attack!, bonus: {} }, { class: 'infantry', armor: 1 })).toBe(6)
  })

  it('a spearman kills a lone enemy worker and then goes idle', () => {
    let w = arena([make(1, 0, 'spearman', 6.5, 10.5), make(2, 1, 'worker', 9.5, 10.5)])
    w = run(w, 400)
    expect(unit(w, 2)).toBeUndefined()
    expect(unit(w, 1)!.task).toEqual({ type: 'idle' })
    expect(unit(w, 1)!.hp).toBe(45)
  })

  it('two units that kill each other on the same tick both die', () => {
    const w0 = arena([make(1, 0, 'worker', 6.5, 10.5, 2), make(2, 1, 'worker', 7.5, 10.5, 2)])
    const w = step(w0, [attack(0, [1], 'unit', 2), attack(1, [2], 'unit', 1)])
    expect(w.units).toEqual([])
  })

  it('an attacker whose target dies goes idle, then picks up the next enemy in sight', () => {
    let w = arena([make(1, 0, 'spearman', 6.5, 10.5), make(2, 1, 'worker', 7.5, 10.5, 1), make(3, 1, 'worker', 10.5, 10.5)])
    w = step(w, [attack(0, [1], 'unit', 2)])
    expect(unit(w, 2)).toBeUndefined()
    w = run(w, 20)
    expect(unit(w, 1)!.task).toMatchObject({ type: 'attack', target: { kind: 'unit', id: 3 } })
  })

  it('archers shoot across water from range', () => {
    let w = arena([make(1, 0, 'archer', 6.5, 10.5), make(2, 1, 'worker', 10.5, 10.5)], splitByWater())
    w = run(w, 60)
    expect(unit(w, 2)!.hp).toBeLessThan(25)
    expect([unit(w, 1)!.x, unit(w, 1)!.y]).toEqual([6.5, 10.5])
  })

  it('records ranged strikes in shots for drawing', () => {
    const w = step(arena([make(1, 0, 'archer', 6.5, 10.5), make(2, 1, 'worker', 10.5, 10.5)]), [attack(0, [1], 'unit', 2)])
    expect(w.shots).toEqual([{ from: { x: 6.5, y: 10.5 }, to: { x: 10.5, y: 10.5 } }])
    expect(step(w).shots).toEqual([])
  })

  it('a melee unit with no path to its target goes idle', () => {
    let w = arena([make(1, 0, 'spearman', 6.5, 10.5), make(2, 1, 'worker', 10.5, 10.5)], splitByWater())
    w = step(w, [attack(0, [1], 'unit', 2)])
    w = run(w, 30)
    expect(unit(w, 1)!.task.type).toBe('idle')
    expect([unit(w, 1)!.x, unit(w, 1)!.y]).toEqual([6.5, 10.5])
    expect(unit(w, 2)!.hp).toBe(25)
  })

  it('destroying a building turns its tiles to grass, idles its builders and drops its queue', () => {
    const w0 = arena([make(1, 0, 'worker', 6.5, 9.5), make(2, 0, 'worker', 7.5, 9.5), make(3, 1, 'swordsman', 13.5, 12.5)])
    let w = step(w0, [{ type: 'build', player: 0, kind: 'house', x: 11, y: 10, workerIds: [1, 2] }])
    const house = w.nextId - 1
    // The house is nearly gone and the town center is about to fall, with a worker queued.
    w = {
      ...w,
      players: [{ gatherPercent: 100, age: 0, researched: [], gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [], stock: { ...w.players[0]!.stock, food: 150 } }, w.players[1]!],
      buildings: w.buildings.map((b) => (b.id === house ? { ...b, hp: 1 } : b.id === 6 ? { ...b, hp: 1, queue: [{ kind: 'worker' as const, ticksLeft: 100 }] } : b)),
    }
    w = step(w, [attack(1, [3], 'building', house)])
    expect(w.buildings.some((b) => b.id === house)).toBe(false)
    for (const [x, y] of [[11, 10], [12, 10], [11, 11], [12, 11]] as const) expect(w.terrain.tiles[y * 64 + x]).toBe(Tile.Grass)
    w = step(w)
    for (const id of [1, 2]) expect(unit(w, id)!.task).toEqual({ type: 'idle' })

    w = { ...w, units: w.units.map((u) => (u.id === 3 ? { ...u, x: 10.5, y: 5.5 } : u)) }
    w = step(w, [attack(1, [3], 'building', 6)])
    for (let t = 0; t < 60 && w.buildings.some((b) => b.id === 6); t++) w = step(w)
    expect(w.buildings.some((b) => b.id === 6)).toBe(false)
    expect(w.players[0]!.stock.food).toBe(150) // the queued worker's food is lost, not refunded
  })

  it("destroying the player's only house lowers the cap to 5", () => {
    let w = arena([make(1, 1, 'swordsman', 13.5, 12.5)])
    w = step(w, [{ type: 'build', player: 0, kind: 'house', x: 11, y: 10, workerIds: [] }])
    const house = w.nextId - 1
    w = { ...w, buildings: w.buildings.map((b) => (b.id === house ? { ...b, progress: buildingStats('house').buildTicks, hp: 1 } : b)) }
    expect(populationCap(w, 0)).toBe(10)
    w = step(w, [attack(1, [1], 'building', house)])
    expect(populationCap(w, 0)).toBe(5)
  })

  it("attack orders on own units, unknown ids or other players' units change nothing", () => {
    const w = arena([make(1, 0, 'spearman', 6.5, 10.5), make(2, 0, 'worker', 7.5, 10.5), make(3, 1, 'worker', 20.5, 20.5)])
    for (const command of [attack(0, [1], 'unit', 2), attack(0, [1], 'unit', 99), attack(0, [1], 'building', 6), attack(0, [3], 'unit', 3), attack(1, [1], 'unit', 3)]) {
      expect(step(w, [command])).toEqual(step(w))
    }
  })

  it('combat is deterministic over 2000 ticks', () => {
    const play = () => {
      const units: Unit[] = []
      const kinds: UnitKind[] = ['spearman', 'swordsman', 'archer', 'cavalry']
      for (let i = 0; i < 8; i++) units.push(make(1 + i, 0, kinds[i % 4]!, 5.5 + i, 10.5))
      for (let i = 0; i < 8; i++) units.push(make(20 + i, 1, kinds[i % 4]!, 5.5 + i, 13.5))
      let w = arena(units)
      w = step(w, [attack(0, [1, 2, 3, 4, 5, 6, 7, 8], 'unit', 20)])
      return run(w, 2000)
    }
    const a = play()
    expect(a.units.length).toBeLessThan(16)
    expect(a).toEqual(play())
  })

  describe('attack-move and towers', () => {
    const attackMove = (unitIds: number[], x: number, y: number): Command => ({ type: 'attackMove', player: 0, unitIds, target: { x, y } })
    const move = (unitIds: number[], x: number, y: number): Command => ({ type: 'move', player: 0, unitIds, target: { x, y } })
    const marchers = () => [make(1, 0, 'spearman', 5.5, 10.5), make(2, 0, 'spearman', 5.5, 11.5), make(3, 1, 'worker', 12.5, 10.5)]

    it('attack-moving soldiers fight enemies on the way, then carry on to the goal', () => {
      let w = step(arena(marchers(), openGrass()), [attackMove([1, 2], 25.5, 10.5)])
      expect(unit(w, 1)!.task).toMatchObject({ type: 'attackMove' })
      w = run(w, 800)
      expect(unit(w, 3)).toBeUndefined()
      for (const id of [1, 2]) {
        expect(unit(w, id)!.task).toEqual({ type: 'idle' })
        expect(unit(w, id)!.x).toBeGreaterThan(22)
      }
    })

    it('an attack-mover that sees an enemy building stops to attack it', () => {
      const camp: Building = { id: 50, owner: 1, kind: 'house', x: 9, y: 4, progress: buildingStats('house').buildTicks, queue: [], hp: 40 }
      let w: World = { ...arena([make(1, 0, 'swordsman', 5.5, 10.5)], openGrass()), buildings: [camp] }
      w = run(step(w, [attackMove([1], 25.5, 10.5)]), 300)
      expect(w.buildings.find((b) => b.id === 50)).toBeUndefined()
    })

    it('workers in an attack-move just move', () => {
      const w = step(arena([make(1, 0, 'worker', 5.5, 10.5)], openGrass()), [attackMove([1], 25.5, 10.5)])
      expect(unit(w, 1)!.task).toEqual({ type: 'move' })
    })

    it('a plain move walks past enemies without fighting', () => {
      const w = run(step(arena(marchers(), openGrass()), [move([1, 2], 25.5, 10.5)]), 400)
      expect(unit(w, 3)!.hp).toBe(25)
      expect(unit(w, 1)!.x).toBeGreaterThan(22)
    })

    it('a tower shoots the nearest enemy in range and not one out of range', () => {
      const units = [make(1, 1, 'worker', 12.5, 10.5), make(2, 1, 'worker', 14.5, 10.5), make(3, 1, 'worker', 20.5, 10.5)]
      let w: World = { ...arena(units, openGrass()), buildings: [tower(50, 0, 10, 10)] }
      w = step(w)
      expect(w.units.map((u) => u.hp)).toEqual([18, 25, 25])
      expect(w.shots).toEqual([{ from: { x: 10.5, y: 10.5 }, to: { x: 12.5, y: 10.5 } }])
      w = run(w, 300)
      expect(unit(w, 1)).toBeUndefined()
      expect(unit(w, 3)!.hp).toBe(25)
    })

    it('an unfinished tower does not shoot', () => {
      const w = run({ ...arena([make(1, 1, 'worker', 12.5, 10.5)], openGrass()), buildings: [tower(50, 0, 10, 10, false)] }, 100)
      expect(unit(w, 1)!.hp).toBe(25)
    })

    it('60 against 60 for 600 ticks takes under 1500 ms', () => {
      const kinds: UnitKind[] = ['spearman', 'swordsman', 'archer', 'cavalry']
      const units: Unit[] = []
      for (let i = 0; i < 60; i++) units.push(make(1 + i, 0, kinds[i % 4]!, 2.5 + (i % 12), 20.5 + Math.floor(i / 12)))
      for (let i = 0; i < 60; i++) units.push(make(101 + i, 1, kinds[i % 4]!, 2.5 + (i % 12), 40.5 + Math.floor(i / 12)))
      let w = arena(units, openGrass())
      const start = performance.now()
      w = step(w, [
        attackMove(units.slice(0, 60).map((u) => u.id), 8.5, 42.5),
        { type: 'attackMove', player: 1, unitIds: units.slice(60).map((u) => u.id), target: { x: 8.5, y: 22.5 } },
      ])
      w = run(w, 600)
      const ms = performance.now() - start
      expect(w.units.length).toBeLessThan(120)
      expect(ms).toBeLessThan(1500)
    })
  })

  describe('review fixes', () => {
    it('a unit strikes at most once per attackTicks, however often its orders change', () => {
      let w = arena([make(1, 0, 'swordsman', 10.5, 10.5), make(2, 1, 'cavalry', 11.5, 10.5)], openGrass())
      for (let i = 0; i < 80; i++) {
        const order: Command = i % 2 === 0 ? attack(0, [1], 'unit', 2) : { type: 'move', player: 0, unitIds: [1], target: { x: 10.5, y: 10.5 } }
        w = step(w, [order])
      }
      // Swordsman against cavalry does 7 − 2 = 5 per strike: two strikes in 80 ticks at most.
      expect(unit(w, 2)!.hp).toBeGreaterThanOrEqual(100)
    })

    it('an attack-mover that picked a building turns on enemy units that attack it', () => {
      const house: Building = { id: 50, owner: 1, kind: 'house', x: 12, y: 10, progress: buildingStats('house').buildTicks, queue: [], hp: 500 }
      let w: World = { ...arena([make(1, 0, 'swordsman', 10.5, 10.5)], openGrass()), buildings: [house] }
      w = step(w, [{ type: 'attackMove', player: 0, unitIds: [1], target: { x: 30.5, y: 10.5 } }])
      expect(unit(w, 1)!.task).toMatchObject({ type: 'attack', target: { kind: 'building', id: 50 } })
      w = { ...w, units: [...w.units, make(2, 1, 'spearman', 9.5, 10.5)] }
      w = step(w, [attack(1, [2], 'unit', 1)])
      w = run(w, 200)
      expect(unit(w, 2)?.hp ?? 0).toBeLessThan(statsOf('spearman').hp)
    })

    it('a building the player ordered attacked stays the target', () => {
      const house: Building = { id: 50, owner: 1, kind: 'house', x: 12, y: 10, progress: buildingStats('house').buildTicks, queue: [], hp: 500 }
      let w: World = { ...arena([make(1, 0, 'swordsman', 11.5, 10.5), make(2, 1, 'worker', 9.5, 10.5)], openGrass()), buildings: [house] }
      w = run(step(w, [attack(0, [1], 'building', 50)]), 100)
      expect(unit(w, 1)!.task).toMatchObject({ type: 'attack', target: { kind: 'building', id: 50 } })
    })

    it('an archer ordered at a target across water walks to the near bank and shoots', () => {
      let w = arena([make(1, 0, 'archer', 2.5, 10.5), make(2, 1, 'spearman', 12.5, 10.5)], splitByWater())
      w = step(w, [attack(0, [1], 'unit', 2)])
      w = run(w, 300)
      expect(unit(w, 2)?.hp ?? 0).toBeLessThan(statsOf('spearman').hp)
    })
  })

  it('a caravan never attacks', () => {
    expect(canAttack('caravan', 'unit')).toBe(false)
    expect(canAttack('caravan', 'building')).toBe(false)
    let w = arena([make(1, 0, 'caravan', 20.5, 20.5), make(2, 1, 'worker', 21.5, 20.5)], openGrass())
    for (let i = 0; i < 200; i++) w = step(w)
    expect(w.units.find((u) => u.id === 2)!.hp).toBe(statsOf('worker').hp)
  })

  it('a caravan told to attack walks to the target instead', () => {
    const w = arena([make(1, 0, 'caravan', 10.5, 10.5), make(2, 1, 'worker', 30.5, 10.5)], openGrass())
    const after = step(w, [{ type: 'attack', player: 0, unitIds: [1], target: { kind: 'unit', id: 2 } }])
    const caravan = after.units.find((u) => u.id === 1)!
    expect(caravan.task.type).toBe('move')
    expect(caravan.path.length).toBeGreaterThan(0)
  })

  it('deaths count as losses for their owner', () => {
    let w = arena([make(1, 0, 'worker', 20.5, 20.5, 1), make(2, 1, 'archer', 23.5, 20.5)], openGrass())
    for (let i = 0; i < 100 && w.units.some((u) => u.id === 1); i++) w = step(w)
    expect(w.units.some((u) => u.id === 1)).toBe(false)
    expect(w.players[0]!.lostUnits).toBe(1)
    expect(w.players[1]!.lostUnits).toBe(0)
  })

  it('a destroyed building counts as lost', () => {
    const house: Building = { id: 3, owner: 0, kind: 'house', x: 20, y: 20, progress: buildingStats('house').buildTicks, queue: [], hp: 1 }
    let w: World = { ...arena([make(4, 1, 'spearman', 22.5, 20.5)], openGrass()), buildings: [house] }
    for (let i = 0; i < 100 && w.buildings.length > 0; i++) w = step(w)
    expect(w.buildings).toEqual([])
    expect(w.players[0]!.lostBuildings).toBe(1)
    expect(w.players[1]!.lostBuildings).toBe(0)
  })
})
