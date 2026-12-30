// Tests for cheats in the simulation: what each code does, and that it is recorded and replays the same.
import { describe, it, expect } from 'vitest'
import cheatData from '../../src/data/cheats.json'
import { usedCheats, type CheatId } from '../../src/sim/cheats.ts'
import type { Command } from '../../src/sim/commands.ts'
import { buildingStats, placementProblem } from '../../src/sim/buildings.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const cheat = (id: CheatId, player = 0): Command => ({ type: 'cheat', player, cheat: id })
const freePlay = (): World => createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
const level = (n: number): World => createLevelWorld(levelByNumber(n)!, 'medium')
/** The first spot near the start where player 0 may place a house. */
function houseSpot(world: World): { x: number; y: number } {
  for (let r = 3; r < 20; r++) for (let y = 8 - r; y <= 8 + r; y++) for (let x = 8 - r; x <= 8 + r; x++) {
    if (placementProblem(world, 0, 'house', x, y) === null) return { x, y }
  }
  throw new Error('no spot')
}
const place = (world: World): World => step(world, [{ type: 'build', player: 0, kind: 'house', ...houseSpot(world), workerIds: [] }])
const house = (world: World) => world.buildings.filter((b) => b.owner === 0 && b.kind === 'house').at(-1)!

describe('cheats', () => {
  it('resource cheats add 1000 and are recorded once', () => {
    const start = freePlay()
    const w = step(start, [cheat('timber'), cheat('timber')])
    expect(w.players[0]!.stock.wood - start.players[0]!.stock.wood).toBe(2000)
    expect(w.players[0]!.gathered.wood).toBe(start.players[0]!.gathered.wood)
    expect(usedCheats(w, 0)).toEqual(['timber'])
    for (const [id, kind] of [['full-larder', 'food'], ['bedrock', 'stone'], ['golden-hour', 'gold']] as const) {
      expect(step(start, [cheat(id)]).players[0]!.stock[kind] - start.players[0]!.stock[kind]).toBe(1000)
    }
  })

  it('an unknown cheat changes nothing', () => {
    const start = freePlay()
    const w = step(start, [cheat('toString' as CheatId)])
    expect(w).toEqual(step(start))
    expect(usedCheats(w, 0)).toEqual([])
  })

  it('quick hands finishes buildings at once', () => {
    let w = step(freePlay(), [cheat('quick-hands')])
    w = step(place(w))
    expect(house(w).progress).toBe(buildingStats('house').buildTicks)
    expect(w.players[0]!.built.house).toBe(1)
    w = step(place(w))
    expect(w.players[0]!.built.house).toBe(2)
  })

  it('without quick hands a site with no builders stays unfinished', () => {
    const w = step(place(freePlay()))
    expect(house(w).progress).toBe(0)
    expect(w.players[0]!.built.house).toBeUndefined()
  })

  it('victory now wins a playing level and is recorded', () => {
    const w = step(level(1), [cheat('victory-now')])
    expect(w.mission!.outcome).toBe('won')
    expect(w.mission!.endTick).toBe(1)
    expect(usedCheats(w, 0)).toEqual(['victory-now'])
  })

  it('victory now does nothing in free play or after the end', () => {
    const start = freePlay()
    expect(step(start, [cheat('victory-now')])).toEqual(step(start))
    const lost: World = { ...level(1), mission: { ...level(1).mission!, outcome: 'lost', endTick: 5 } }
    const after = step(lost, [cheat('victory-now')])
    expect(after.mission!.outcome).toBe('lost')
    expect(usedCheats(after, 0)).toEqual([])
  })

  it('clear skies is recorded', () => {
    expect(usedCheats(step(freePlay(), [cheat('clear-skies')]), 0)).toEqual(['clear-skies'])
  })

  it('cheats replay the same', () => {
    const run = () => {
      let w = level(3)
      w = step(w, [cheat('golden-hour'), cheat('quick-hands')])
      for (let i = 0; i < 50; i++) w = step(w)
      return w
    }
    expect(run()).toEqual(run())
  })

  it('victory now ends on the tick the step returns', () => {
    const returned = step(level(1), [cheat('victory-now')])
    expect(returned.mission!.endTick).toBe(returned.tick)
  })

  it('the simulation adds the amount in the data', () => {
    const before = level(1)
    const after = step(before, [cheat('timber')])
    expect(after.players[0]!.stock.wood - before.players[0]!.stock.wood).toBe(cheatData.amount)
  })
})
