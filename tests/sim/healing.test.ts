// Tests for healers: who they heal, how much and how often, and that they never fight.
import { describe, it, expect } from 'vitest'
import type { UnitKind, Unit } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

/** A unit of `kind` for `owner` at (x, y) with `hp`. */
const unit = (id: number, owner: number, kind: UnitKind, x: number, y: number, hp: number): Unit => ({
  id, owner, kind, x, y, path: [], task: { type: 'idle' }, carrying: null, hp,
})

/** A 64×64 world with no units, no opponent AI, and `units` placed. */
function worldWith(units: Unit[]): World {
  const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
  return { ...w, units, opponents: [], nextId: 100 }
}

const run = (w: World, n: number): World => {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}
const hpOf = (w: World, id: number) => w.units.find((u) => u.id === id)!.hp

describe('healing', () => {
  it('a healer heals the most hurt friend in range, 4 every 40 ticks, never above max', () => {
    let w = worldWith([unit(50, 0, 'healer', 20.5, 20.5, 30), unit(51, 0, 'spearman', 21.5, 20.5, 20), unit(52, 0, 'spearman', 22.5, 20.5, 40)])
    w = step(w)
    expect([hpOf(w, 51), hpOf(w, 52)]).toEqual([24, 40])
    w = run(w, 39)
    expect(hpOf(w, 51)).toBe(24)
    w = run(w, 1)
    expect(hpOf(w, 51)).toBe(28)
    w = run(w, 40 * 10)
    expect([hpOf(w, 51), hpOf(w, 52)]).toEqual([45, 45])
  })

  it('a healer never heals enemies or itself and never attacks', () => {
    // The enemy is a worker, which never attacks on its own, so only the healer could change these numbers.
    let w = worldWith([unit(50, 0, 'healer', 20.5, 20.5, 10), unit(51, 1, 'worker', 21.5, 20.5, 10)])
    w = run(w, 200)
    expect([hpOf(w, 50), hpOf(w, 51)]).toEqual([10, 10])
    w = step(w, [{ type: 'attack', player: 0, unitIds: [50], target: { kind: 'unit', id: 51 } }])
    const healer = w.units.find((u) => u.id === 50)!
    expect(healer.task.type).toBe('move')
    w = run(w, 100)
    expect(hpOf(w, 51)).toBe(10)
  })

  it('a healer on attack-move stays with the fight and heals', () => {
    // Two spearmen and a healer attack-move east along a clear row, past two enemy spearmen.
    let w = worldWith([
      unit(50, 0, 'healer', 19.5, 30.5, 30), unit(51, 0, 'spearman', 20.5, 30.5, 45), unit(52, 0, 'spearman', 20.5, 31.5, 45),
      unit(60, 1, 'spearman', 26.5, 30.5, 45), unit(61, 1, 'spearman', 26.5, 31.5, 45),
    ])
    w = step(w, [{ type: 'attackMove', player: 0, unitIds: [50, 51, 52], target: { x: 50.5, y: 30.5 } }])
    let healed = false
    let last = new Map(w.units.map((u) => [u.id, u.hp]))
    for (let i = 0; i < 300; i++) {
      w = step(w)
      for (const u of w.units) if (u.owner === 0 && u.kind === 'spearman' && u.hp > (last.get(u.id) ?? u.hp)) healed = true
      last = new Map(w.units.map((u) => [u.id, u.hp]))
    }
    expect(healed).toBe(true)
    expect(w.units.find((u) => u.id === 50)!.x).toBeLessThan(35)
  })
})
