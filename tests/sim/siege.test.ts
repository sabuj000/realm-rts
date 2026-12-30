// Tests for siege rams and the workshop: what rams may hit, how hard, and who unlocks them.
import { describe, it, expect } from 'vitest'
import { buildingStats, footprint, placementProblem, withBuildingTiles, type Building, type BuildingKind } from '../../src/sim/buildings.ts'
import { damage } from '../../src/sim/combat.ts'
import type { Age } from '../../src/sim/research.ts'
import { statsOf, type Unit, type UnitKind } from '../../src/sim/units.ts'
import { unitStatsFor } from '../../src/sim/upgrades.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const RICH = { food: 5000, wood: 5000, stone: 5000, gold: 5000 }

const unit = (id: number, owner: number, kind: UnitKind, x: number, y: number): Unit => ({
  id, owner, kind, x, y, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp,
})

/** A 64×64 world with no units, no opponent AI, and player 0 at `age` with plenty of stock. */
function newWorld(age: Age, units: Unit[] = []): World {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return { ...w, units, opponents: [], nextId: 100, players: w.players.map((p, i) => (i === 0 ? { ...p, age, stock: RICH } : p)) }
}

/** `w` with a complete building of `kind` for `owner` at (x, y). */
function withBuilding(w: World, owner: number, kind: BuildingKind, x: number, y: number, id: number): World {
  const b: Building = { id, owner, kind, x, y, progress: buildingStats(kind).buildTicks, queue: [], hp: buildingStats(kind).hp }
  return { ...w, buildings: [...w.buildings, b], terrain: withBuildingTiles(w.terrain, footprint(b)) }
}

const run = (w: World, n: number): World => {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

describe('siege', () => {
  it('a siege ram attacks buildings but never units', () => {
    const w0 = withBuilding(newWorld(2, [unit(50, 0, 'siegeRam', 20.5, 20.5), unit(51, 1, 'spearman', 21.5, 20.5)]), 1, 'house', 20, 22, 60)
    let w = run(w0, 10)
    const ram = w.units.find((u) => u.id === 50)!
    expect(ram.task).toMatchObject({ type: 'attack', target: { kind: 'building', id: 60 } })

    w = step(w0, [{ type: 'attack', player: 0, unitIds: [50], target: { kind: 'unit', id: 51 } }])
    expect(w.units.find((u) => u.id === 50)!.task.type).toBe('move')
    for (let i = 0; i < 200; i++) {
      w = step(w)
      const spear = w.units.find((u) => u.id === 51)
      if (spear) expect(spear.hp).toBe(statsOf('spearman').hp)
    }
  })

  it('a ram hits a house for 35', () => {
    expect(damage(unitStatsFor(newWorld(2).players[0], 'siegeRam'), { class: 'building', armor: 3 })).toBe(35)
  })

  it('swordsmen are the answer to rams', () => {
    expect(damage(statsOf('swordsman'), { class: 'siege', armor: statsOf('siegeRam').armor })).toBe(9)
  })

  it('the workshop needs Empire and trains rams; the barracks trains healers in Kingdom', () => {
    expect(placementProblem(newWorld(1), 0, 'workshop', 20, 20)).toBe('age')
    expect(placementProblem(newWorld(2), 0, 'workshop', 20, 20)).toBeNull()
    const ws = step(withBuilding(newWorld(2), 0, 'workshop', 20, 20, 60), [{ type: 'train', player: 0, buildingId: 60, kind: 'siegeRam' }])
    expect(ws.buildings.find((b) => b.id === 60)!.queue).toEqual([{ kind: 'siegeRam', ticksLeft: statsOf('siegeRam').trainTicks - 1 }])
    for (const [age, queued] of [[0, 0], [1, 1]] as const) {
      const b = step(withBuilding(newWorld(age), 0, 'barracks', 20, 20, 60), [{ type: 'train', player: 0, buildingId: 60, kind: 'healer' }])
      expect(b.buildings.find((x) => x.id === 60)!.queue).toHaveLength(queued)
    }
  })
})
