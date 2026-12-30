// Tests for the computer opponent's economy: workers, gathering and its build order.
import { describe, it, expect } from 'vitest'
import { economyCommands, findSite } from '../../src/sim/ai/economy.ts'
import { buildingStats, footprint, isComplete, population, populationCap, withBuildingTiles } from '../../src/sim/buildings.ts'
import { Tile } from '../../src/sim/terrain.ts'
import { researchStats } from '../../src/sim/research.ts'
import { statsOf } from '../../src/sim/units.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'

const newWorld = (): World => createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })

/** Runs `w` for `n` ticks, calling `each` after every tick. */
function run(w: World, n: number, each: (w: World) => void = () => {}): World {
  for (let i = 0; i < n; i++) {
    w = step(w)
    each(w)
  }
  return w
}

const enemyWorkers = (w: World) => w.units.filter((u) => u.owner === 1 && u.kind === 'worker')

describe('AI economy', () => {
  it('the AI trains workers and gathers', () => {
    const w0 = newWorld()
    const w = run(w0, 2400)
    expect(enemyWorkers(w).length).toBeGreaterThanOrEqual(9)
    // A working AI spends what it gathers, so count its stock plus what it has paid for since the start.
    const total = (c: Partial<Record<string, number>>) => Object.values(c).reduce((a: number, n) => a + (n ?? 0), 0)
    const startIds = new Set([...w0.units, ...w0.buildings].map((x) => x.id))
    let worth = total(w.players[1]!.stock)
    for (const b of w.buildings) {
      if (b.owner !== 1) continue
      if (!startIds.has(b.id)) worth += total(buildingStats(b.kind).cost)
      for (const q of b.queue) worth += total('research' in q ? researchStats(q.research).cost : statsOf(q.kind).cost)
    }
    for (const u of w.units) if (u.owner === 1 && !startIds.has(u.id)) worth += total(statsOf(u.kind).cost)
    expect(worth - total(w0.players[1]!.stock)).toBeGreaterThanOrEqual(500)
  })

  it('the AI follows its build order', () => {
    const w = run(newWorld(), 6000)
    const done = (kind: string) => w.buildings.some((b) => b.owner === 1 && b.kind === kind && isComplete(b))
    expect(done('house')).toBe(true)
    expect(done('lumberCamp')).toBe(true)
    expect(done('barracks')).toBe(true)
  })

  it('the AI builds a house before it runs out of room', () => {
    // Samples every 100 ticks; at the cap with no house going up must never last longer than 600 ticks.
    let stuck = 0
    let longest = 0
    run(newWorld(), 6000, (w) => {
      if (w.tick % 100 !== 0) return
      const full = population(w, 1) >= populationCap(w, 1)
      const building = w.buildings.some((b) => b.owner === 1 && b.kind === 'house' && !isComplete(b))
      stuck = full && !building ? stuck + 1 : 0
      longest = Math.max(longest, stuck)
    })
    expect(longest).toBeLessThanOrEqual(6)
  })

  it('findSite returns a free spot near the point and none inside a wall of buildings', () => {
    const w0 = newWorld()
    const open: World = { ...w0, terrain: { ...w0.terrain, tiles: new Uint8Array(64 * 64) }, units: [], buildings: [] }
    const site = findSite(open, 1, 'house', { x: 20, y: 20 }, 14)!
    expect(site).not.toBeNull()
    const r = footprint({ kind: 'house', ...site })
    expect((r.x + r.w / 2 - 20) ** 2 + (r.y + r.h / 2 - 20) ** 2).toBeLessThanOrEqual(16)
    let walled = open.terrain
    walled = withBuildingTiles(walled, { x: 0, y: 0, w: 64, h: 64 })
    expect(findSite({ ...open, terrain: walled }, 1, 'house', { x: 20, y: 20 }, 14)).toBeNull()
  })

  it('an AI with no stock and no workers does nothing for 2000 ticks without throwing', () => {
    const w0 = newWorld()
    const empty = { food: 0, wood: 0, stone: 0, gold: 0 }
    const start: World = { ...w0, units: w0.units.filter((u) => u.owner !== 1), players: [w0.players[0]!, { ...w0.players[1]!, stock: empty }] }
    const w = run(start, 2000)
    expect(w.units.filter((u) => u.owner === 1)).toEqual([])
    expect(w.buildings.filter((b) => b.owner === 1)).toEqual(start.buildings.filter((b) => b.owner === 1))
    expect(w.players[1]).toEqual(start.players[1])
  })

  it('an AI whose town center is gone keeps running', () => {
    const w0 = newWorld()
    const tc = w0.buildings.find((b) => b.id === 7)!
    const start: World = { ...w0, buildings: w0.buildings.filter((b) => b.id !== 7), terrain: { ...w0.terrain, tiles: w0.terrain.tiles.slice() } }
    const r = footprint(tc)
    for (let y = r.y; y < r.y + r.h; y++) start.terrain.tiles.fill(Tile.Grass, y * 64 + r.x, y * 64 + r.x + r.w)
    const w = run(start, 2000)
    expect(w.buildings.filter((b) => b.owner === 1)).toEqual([])
    expect(buildingStats('townCenter').hp).toBe(1600) // sanity: data unchanged
  })
  it('the AI sends workers back to a building nobody is working on', () => {
    const w0 = newWorld()
    const abandoned = { id: 90, owner: 1, kind: 'house' as const, x: 50, y: 46, progress: 120, queue: [], hp: 500 }
    const w: World = { ...w0, buildings: [...w0.buildings, abandoned] }
    const commands = economyCommands(w, w.opponents[0]!)
    expect(commands).toContainEqual({ type: 'construct', player: 1, buildingId: 90, workerIds: [8, 9] })
  })

  it('the AI farms its own farms before walking far for berries', () => {
    const w0 = newWorld()
    const tc = footprint(w0.buildings.find((b) => b.id === 7)!)
    const tiles = w0.terrain.tiles.slice()
    // Clear every berry bush within 20 tiles of the enemy town center.
    for (let i = 0; i < tiles.length; i++) {
      const x = i % 64
      const y = Math.floor(i / 64)
      if (tiles[i] === Tile.Berries && (x - tc.x) ** 2 + (y - tc.y) ** 2 <= 400) tiles[i] = Tile.Grass
    }
    const farm = { id: 90, owner: 1, kind: 'farm' as const, x: 50, y: 50, progress: 300, queue: [], hp: 400, food: 300 }
    const w: World = { ...w0, terrain: withBuildingTiles({ ...w0.terrain, tiles }, footprint(farm)), buildings: [...w0.buildings, farm] }
    const commands = economyCommands(w, w.opponents[0]!)
    expect(commands).toContainEqual(expect.objectContaining({ type: 'gather', player: 1, x: 50, y: 50 }))
  })
})
