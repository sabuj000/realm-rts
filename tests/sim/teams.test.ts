// Tests for teams: players on one team never fight each other.
import { describe, it, expect } from 'vitest'
import { buildingStats, type Building } from '../../src/sim/buildings.ts'
import { nearestEnemy } from '../../src/sim/combat.ts'
import { statsOf, type Unit, type UnitKind } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A unit at full hp, standing still. */
const make = (id: number, owner: number, kind: UnitKind, x: number, y: number): Unit =>
  ({ id, owner, kind, x, y, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp })

/** A 40×40 all-grass world with three players on `teams`, holding only `units` and `buildings`. */
function arena(teams: number[], units: Unit[], buildings: Building[] = []): World {
  const w = createWorld({ seed: 3, mapWidth: 40, mapHeight: 40 })
  return {
    ...w,
    terrain: { width: 40, height: 40, tiles: new Uint8Array(40 * 40) },
    players: [w.players[0]!, w.players[1]!, w.players[1]!],
    teams,
    units,
    buildings,
    opponents: [],
    nextId: 100,
  }
}

/** Steps `w` `n` times with no commands. */
function run(w: World, n: number): World {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

const pair = () => [make(1, 1, 'spearman', 20.5, 20.5), make(2, 2, 'spearman', 21.5, 20.5)]
const fullHp = (w: World) => w.units.every((u) => u.hp === statsOf(u.kind).hp)

describe('teams', () => {
  it('allies never fight', () => {
    expect(fullHp(run(arena([0, 1, 1], pair()), 200))).toBe(true)
  })

  it('enemies still fight', () => {
    expect(fullHp(run(arena([0, 1, 2], pair()), 200))).toBe(false)
  })

  it("an ally's building is not a target", () => {
    const camp: Building = { id: 3, owner: 2, kind: 'barracks', x: 22, y: 20, progress: buildingStats('barracks').buildTicks, queue: [], hp: buildingStats('barracks').hp }
    const w = arena([0, 1, 1], [make(1, 1, 'spearman', 20.5, 20.5)], [camp])
    expect(nearestEnemy(w, 1, 20.5, 20.5, 6)).toBeNull()
  })

  it('attack orders on an ally are refused', () => {
    const w = arena([0, 1, 1], [make(1, 1, 'spearman', 10.5, 10.5), make(2, 2, 'spearman', 30.5, 30.5)])
    const after = step(w, [{ type: 'attack', player: 1, unitIds: [1], target: { kind: 'unit', id: 2 } }])
    expect(after.units[0]!.task).toEqual({ type: 'idle' })
  })

  it("an ally's tower spares idle and attack-moving units", () => {
    const tower: Building = { id: 3, owner: 2, kind: 'tower', x: 20, y: 20, progress: buildingStats('tower').buildTicks, queue: [], hp: buildingStats('tower').hp }
    const units = () => [make(1, 1, 'spearman', 22.5, 20.5), make(2, 1, 'spearman', 18.5, 25.5)]
    const go = (w: World) => run(step(w, [{ type: 'attackMove', player: 1, unitIds: [2], target: { x: 21.5, y: 22.5 } }]), 400)
    const allies = go(arena([0, 1, 1], units(), [tower]))
    expect(fullHp(allies)).toBe(true)
    expect(allies.buildings[0]!.hp).toBe(buildingStats('tower').hp)
    expect(fullHp(go(arena([0, 1, 2], units(), [tower])))).toBe(false) // the same setup as enemies does fight
  })
})
