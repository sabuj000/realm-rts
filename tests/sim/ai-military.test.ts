// Tests for the computer opponent's army: training, counters, waves, defence and retreat.
import { describe, it, expect } from 'vitest'
import { counterFor, militaryCommands } from '../../src/sim/ai/military.ts'
import { footprint } from '../../src/sim/buildings.ts'
import type { Difficulty } from '../../src/sim/difficulty.ts'
import { createRng } from '../../src/sim/rng.ts'
import { statsOf, type Unit, type UnitKind } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = (difficulty: Difficulty = 'medium', seed = 1): World => createWorld({ seed, mapWidth: 64, mapHeight: 64, difficulty })

/** An idle soldier of `kind` for `owner` at tile centre (x, y). */
const soldier = (id: number, owner: number, kind: UnitKind, x: number, y: number): Unit => ({
  id, owner, kind, x: x + 0.5, y: y + 0.5, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp,
})

/** Runs `w` for `n` ticks, calling `each` after every tick. */
function run(w: World, n: number, each: (w: World) => void = () => {}): World {
  for (let i = 0; i < n; i++) {
    w = step(w)
    each(w)
  }
  return w
}

const centre = (w: World, id: number) => {
  const r = footprint(w.buildings.find((b) => b.id === id)!)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

describe('AI military', () => {
  it('counterFor picks the answer to the most numerous class', () => {
    const w = newWorld()
    const mixed: World = { ...w, units: [...w.units, soldier(50, 0, 'cavalry', 10, 12), soldier(51, 0, 'cavalry', 11, 12), soldier(52, 0, 'archer', 12, 12)] }
    expect(counterFor(mixed, 0)).toBe('spearman')
    expect(counterFor(w, 0)).toBeNull()
  })

  it("on Hard the AI counters the player's cavalry", () => {
    const w0 = newWorld('hard')
    const riders = [0, 1, 2, 3, 4, 5].map((i) => soldier(60 + i, 0, 'cavalry', 6 + i, 12))
    const seen = new Set<string>()
    run({ ...w0, units: [...w0.units, ...riders], nextId: 100 }, 4800, (w) => {
      if (w.tick % 20 !== 0) return
      for (const u of w.units) if (u.owner === 1 && statsOf(u.kind).class === 'infantry') seen.add(u.kind)
      for (const b of w.buildings) if (b.owner === 1 && b.kind === 'barracks') for (const q of b.queue) if (!('research' in q)) seen.add(q.kind)
    })
    expect([...seen]).toEqual(['spearman'])
  })

  it('no wave leaves before the first attack time', () => {
    for (const d of ['beginner', 'medium', 'hard'] as const) {
      const w0 = newWorld(d)
      const first = w0.opponents[0]!.nextAttackTick
      run(w0, first - 1, (w) => {
        if (w.tick % 20 === 0) expect(w.opponents[0]!.wave).toBe(0)
      })
    }
  })

  it('a Medium AI attacks an idle player', () => {
    const started = performance.now()
    const tc = centre(newWorld(), 6)
    let reached = false
    const w = run(newWorld(), 12000, (w) => {
      if (reached || w.tick % 20 !== 0) return
      reached = w.units.some((u) => u.owner === 1 && u.kind !== 'worker' && (u.x - tc.x) ** 2 + (u.y - tc.y) ** 2 <= 64)
    })
    expect(reached).toBe(true)
    expect(w.opponents[0]!.wave).toBeGreaterThanOrEqual(1)
    expect(performance.now() - started).toBeLessThan(8000)
  })

  it("Hard soldiers retreat when hurt and Medium ones don't", () => {
    for (const [d, retreats] of [['hard', true], ['medium', false]] as const) {
      const w0 = newWorld(d)
      const hurt: Unit = { ...soldier(70, 1, 'swordsman', 40, 40), hp: 15, task: { type: 'attack', target: { kind: 'unit', id: 71 }, chaseTile: null, repathIn: 0 } }
      const w: World = { ...w0, units: [...w0.units, hurt, soldier(71, 0, 'spearman', 41, 40)] }
      const { commands } = militaryCommands(w, w.opponents[0]!, createRng(1))
      const moved = commands.some((c) => c.type === 'move' && c.unitIds.includes(70))
      expect(moved).toBe(retreats)
    }
  })

  it('with no player buildings the wave targets a unit or waits', () => {
    const w0 = newWorld()
    const army = [0, 1, 2, 3, 4].map((i) => soldier(80 + i, 1, 'spearman', 50 + i, 48))
    const bare: World = { ...w0, tick: 6000, units: [...w0.units, ...army], buildings: w0.buildings.filter((b) => b.owner !== 0) }
    const sent = militaryCommands(bare, bare.opponents[0]!, createRng(1))
    const nearest = bare.units.find((u) => u.id === 5)! // worker 5 at (10.5, 8.5) is the player's unit nearest the enemy town center
    expect(sent.commands).toContainEqual({ type: 'attackMove', player: 1, unitIds: [80, 81, 82, 83, 84], target: { x: nearest.x, y: nearest.y } })
    expect(sent.opponent.wave).toBe(1)

    const empty: World = { ...bare, units: bare.units.filter((u) => u.owner !== 0) }
    const waited = militaryCommands(empty, empty.opponents[0]!, createRng(1))
    expect(waited.commands.filter((c) => c.type === 'attackMove')).toEqual([])
    expect(waited.opponent.wave).toBe(0)
  })

  it('a wave still leaves after the AI loses its town center', () => {
    const w0 = newWorld('hard')
    const army = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => soldier(80 + i, 1, 'spearman', 46 + i, 48))
    const w: World = { ...w0, tick: w0.opponents[0]!.nextAttackTick, units: [...w0.units, ...army], buildings: w0.buildings.filter((b) => b.id !== 7) }
    const { commands } = militaryCommands(w, w.opponents[0]!, createRng(1))
    expect(commands).toContainEqual({ type: 'attackMove', player: 1, unitIds: [80, 81, 82, 83, 84, 85], target: centre(w, 6) })
  })

  it('the same seed and difficulty replay exactly', () => {
    const a = run(newWorld('medium', 7), 6000)
    const b = run(newWorld('medium', 7), 6000)
    expect(a).toEqual(b)
    expect(run(newWorld('hard', 7), 6000)).not.toEqual(a)
  })
  it('a wave sends exactly its size, so Beginner never attacks with more than Hard', () => {
    for (const [d, size] of [['beginner', 3], ['medium', 5], ['hard', 6]] as const) {
      const w0 = newWorld(d)
      const army = Array.from({ length: 20 }, (_, i) => soldier(80 + i, 1, 'spearman', 40 + (i % 10), 46 + Math.floor(i / 10)))
      const w: World = { ...w0, tick: w0.opponents[0]!.nextAttackTick, units: [...w0.units, ...army] }
      const { commands } = militaryCommands(w, w.opponents[0]!, createRng(1))
      const wave = commands.find((c) => c.type === 'attackMove')
      expect(wave?.type === 'attackMove' && wave.unitIds.length).toBe(size)
    }
  })

  it('on Hard a wounded soldier at home is not sent out again', () => {
    const w0 = newWorld('hard')
    const healthy = Array.from({ length: 6 }, (_, i) => soldier(80 + i, 1, 'spearman', 46 + i, 48))
    const hurt: Unit = { ...soldier(90, 1, 'spearman', 45, 48), hp: 10 }
    const w: World = { ...w0, tick: w0.opponents[0]!.nextAttackTick, units: [...w0.units, hurt, ...healthy] }
    const { commands } = militaryCommands(w, w.opponents[0]!, createRng(1))
    const sent = commands.flatMap((c) => (c.type === 'attackMove' ? c.unitIds : []))
    expect(sent).toHaveLength(6)
    expect(sent).not.toContain(90)
    // Defending doesn't take it either.
    const raider = soldier(91, 0, 'spearman', 50, 50)
    const defend = militaryCommands({ ...w, tick: 0, units: [...w.units, raider] }, w.opponents[0]!, createRng(1))
    expect(defend.commands.flatMap((c) => (c.type === 'attackMove' ? c.unitIds : []))).not.toContain(90)
  })
})
