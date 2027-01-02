// Tests for the campaign levels: every file is valid, builds on every difficulty, runs, and the first two can be won.
import { describe, it, expect } from 'vitest'
import { LEVELS, levelByNumber } from '../../src/levels/index.ts'
import { checkLevel, createLevelWorld, type Level } from '../../src/sim/level.ts'
import { DIFFICULTIES } from '../../src/sim/difficulty.ts'
import { STARTING_STOCK } from '../../src/sim/economy.ts'
import type { Command } from '../../src/sim/commands.ts'
import { placementProblem, populationCap, population, isComplete } from '../../src/sim/buildings.ts'
import { Tile, type TilePoint } from '../../src/sim/terrain.ts'
import { step, type World } from '../../src/sim/world.ts'
import { BUILDING_NAMES } from '../../src/game/names.ts'
import { AGE_NAMES } from '../../src/sim/research.ts'
import { buildingStats } from '../../src/sim/buildings.ts'
import { statsOf } from '../../src/sim/units.ts'

/** A long test: these run thousands of ticks. */
const LONG = 60_000

const level = (n: number): Level => levelByNumber(n)!

/** Steps `w` `n` times with no commands. */
function run(w: World, n: number): World {
  for (let i = 0; i < n; i++) w = step(w)
  return w
}

describe('levels', () => {
  it('a hint that names a building or unit the player cannot have yet says which age it needs', () => {
    const things: [string, number][] = [
      ...Object.entries(BUILDING_NAMES).map(([kind, name]): [string, number] => [name.toLowerCase(), buildingStats(kind as keyof typeof BUILDING_NAMES).age]),
      ['cavalry', statsOf('cavalry').age], ['swordsm', statsOf('swordsman').age], ['healer', statsOf('healer').age], ['siege ram', statsOf('siegeRam').age],
    ]
    const problems: string[] = []
    for (const l of LEVELS) {
      const start = l.players[0]!.age ?? 0
      const hint = l.hint.toLowerCase()
      for (const [word, age] of things) {
        if (age > start && hint.includes(word) && !hint.includes(`${AGE_NAMES[age]!.toLowerCase()} age`)) problems.push(`level ${l.number}: '${word}' needs the ${AGE_NAMES[age]} age`)
      }
    }
    expect(problems).toEqual([])
  })

  it('there are ten levels in order', () => {
    expect(LEVELS.map((l) => l.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(LEVELS.map((l) => l.goal.type)).toEqual(['gather', 'train', 'survive', 'destroy', 'age', 'escort', 'hold', 'defeat', 'defeat', 'destroy'])
  })

  it.each(LEVELS.flatMap((l) => DIFFICULTIES.map((d) => [l.number, d] as const)))('level %s builds on %s', (n, d) => {
    const l = level(n)
    const w = createLevelWorld(l, d)
    expect(w.mission!.outcome).toBe('playing')
    expect(w.buildings.some((b) => b.owner === 0)).toBe(true)
    expect(w.players).toHaveLength(l.players.length)
    expect(w.opponents).toHaveLength(l.players.filter((p) => p.ai).length)
  })

  it.each(LEVELS.map((l) => l.number))('level %s never starts the player over the population cap', (n) => {
    const w = createLevelWorld(level(n), 'medium')
    expect(population(w, 0)).toBeLessThanOrEqual(populationCap(w, 0))
  })

  it('levels are deterministic', () => {
    const a = createLevelWorld(level(7), 'medium')
    const b = createLevelWorld(level(7), 'medium')
    expect(a.terrain.tiles).toEqual(b.terrain.tiles)
    expect(a.units).toEqual(b.units)
    expect(a.buildings).toEqual(b.buildings)
  })

  it("difficulty changes the AI's stock, not the player's", () => {
    const food = DIFFICULTIES.map((d) => createLevelWorld(level(8), d).players.map((p) => p.stock.food))
    expect(food.map((f) => f[1])).toEqual([140, 200, 260])
    expect(food.map((f) => f[0])).toEqual([STARTING_STOCK.food, STARTING_STOCK.food, STARTING_STOCK.food])
  })

  it('a level file with a typo names the level', () => {
    const four = level(4)
    const [human, bandits] = four.players
    const badUnit = { ...four, players: [human!, { ...bandits!, units: [{ kind: 'spearmen', at: [35, 35], count: 6 }] }] } as unknown as Level
    expect(() => checkLevel(badUnit)).toThrow(/Level 4/)
    const offMap = { ...four, players: [{ ...human!, buildings: [{ kind: 'barracks', at: [60, 9] }] }, bandits!] } as unknown as Level
    expect(() => checkLevel(offMap)).toThrow(/Level 4/)
    const noSuchPlayer = { ...four, goal: { type: 'defeat', players: [5] } } as unknown as Level
    expect(() => checkLevel(noSuchPlayer)).toThrow(/Level 4/)
  })

  it.each(LEVELS.map((l) => l.number))('level %s runs on hard', (n) => {
    expect(run(createLevelWorld(level(n), 'hard'), 2000).mission!.outcome).toBe('playing')
  }, LONG)

  it('allied AIs in level 9 never turn on each other', () => {
    let w = createLevelWorld(level(9), 'hard')
    const owner = (w: World, id: number) => w.units.find((u) => u.id === id)?.owner ?? w.buildings.find((b) => b.id === id)?.owner
    for (let t = 0; t < 6000; t++) {
      w = step(w)
      if (t % 20 !== 0) continue
      for (const u of w.units) {
        if (u.owner === 0 || u.task.type !== 'attack') continue
        expect(owner(w, u.task.target.id)).not.toBe(u.owner === 1 ? 2 : 1)
      }
    }
  }, LONG)

  it('a building on a blocked tile names the level', () => {
    const three = level(3)
    const [human, bandits] = three.players
    // On top of the town center, whose tiles are taken by the time the barracks is placed.
    const stacked = { ...three, players: [{ ...human!, buildings: [...human!.buildings, { kind: 'barracks', at: [7, 4] }] }, bandits!] } as unknown as Level
    expect(() => createLevelWorld(stacked, 'medium')).toThrow(/Level 3: barracks at 7,4 is blocked/)
  })

  it('level 1 can be won', () => {
    let w = createLevelWorld(level(1), 'medium')
    const kinds = [['food', Tile.Berries], ['wood', Tile.Forest], ['stone', Tile.Stone], ['gold', Tile.Gold]] as const
    for (let t = 0; t < 24000 && w.mission!.outcome === 'playing'; t++) {
      const orders: Command[] = []
      if (t % 200 === 0) {
        const tc = w.buildings.find((b) => b.owner === 0 && b.kind === 'townCenter')!
        if (tc.queue.length === 0 && w.players[0]!.stock.food >= 50 && population(w, 0) < populationCap(w, 0)) {
          orders.push({ type: 'train', player: 0, buildingId: tc.id, kind: 'worker' })
        }
        for (const u of w.units) {
          if (u.owner !== 0 || u.task.type !== 'idle') continue
          // Workers keep at one resource once started, so each gets one by id: the first five cover all four.
          const [, tile] = kinds[u.id % kinds.length]!
          const spot = nearestTile(w, tile, { x: Math.floor(u.x), y: Math.floor(u.y) })
          if (spot) orders.push({ type: 'gather', player: 0, workerIds: [u.id], x: spot.x, y: spot.y })
        }
      }
      w = step(w, orders)
    }
    expect(w.mission!.outcome).toBe('won')
  }, LONG)

  it('level 2 can be won', () => {
    let w = createLevelWorld(level(2), 'medium')
    for (let t = 0; t < 24000 && w.mission!.outcome === 'playing'; t++) {
      const orders: Command[] = []
      if (t % 100 === 0) {
        const me = w.players[0]!
        const mine = w.buildings.filter((b) => b.owner === 0)
        const idle = w.units.filter((u) => u.owner === 0 && u.kind === 'worker' && u.task.type === 'idle')
        const builders = w.units.filter((u) => u.owner === 0 && u.kind === 'worker').slice(0, 2).map((u) => u.id)
        const barracks = mine.find((b) => b.kind === 'barracks')
        if (!barracks && me.stock.wood >= 175) {
          const at = siteFor(w, 'barracks')
          if (at) orders.push({ type: 'build', player: 0, kind: 'barracks', x: at.x, y: at.y, workerIds: builders })
        } else if (barracks && isComplete(barracks)) {
          const housing = mine.some((b) => b.kind === 'house' && !isComplete(b))
          if (!housing && population(w, 0) + barracks.queue.length >= populationCap(w, 0) && me.stock.wood >= 30) {
            const at = siteFor(w, 'house')
            if (at) orders.push({ type: 'build', player: 0, kind: 'house', x: at.x, y: at.y, workerIds: builders.slice(0, 1) })
          } else if (barracks.queue.length < 2 && me.stock.food >= 35 && me.stock.wood >= 25) {
            orders.push({ type: 'train', player: 0, buildingId: barracks.id, kind: 'spearman' })
          }
        }
        // Idle spearmen would crowd the barracks until no new one has room to appear, so march them clear.
        const resting = w.units.filter((u) => u.owner === 0 && u.kind === 'spearman' && u.task.type === 'idle' && Math.abs(u.y - 20) > 2).map((u) => u.id)
        if (resting.length > 0) orders.push({ type: 'move', player: 0, unitIds: resting, target: { x: 20, y: 20 } })
        for (const u of idle) {
          if (orders.some((o) => 'workerIds' in o && o.workerIds.includes(u.id))) continue
          const tile = me.stock.food <= me.stock.wood ? Tile.Berries : Tile.Forest
          const spot = nearestTile(w, tile, { x: Math.floor(u.x), y: Math.floor(u.y) })
          if (spot) orders.push({ type: 'gather', player: 0, workerIds: [u.id], x: spot.x, y: spot.y })
        }
      }
      w = step(w, orders)
    }
    expect(w.mission!.outcome).toBe('won')
  }, LONG)

  it('levels start with no losses or builds', () => {
    for (const l of LEVELS) for (const d of DIFFICULTIES) {
      for (const p of createLevelWorld(l, d).players) expect([p.lostUnits, p.lostBuildings, p.built]).toEqual([0, 0, {}])
    }
  })

  it('hard levels bring more bandits', () => {
    const bandits = (n: number, d: 'beginner' | 'medium' | 'hard') => createLevelWorld(level(n), d).units.filter((u) => u.owner === 1).length
    // Level 3's bandits start with no units; its raids scale instead (below).
    for (const n of [4, 6]) {
      expect(bandits(n, 'beginner')).toBeLessThan(bandits(n, 'medium'))
      expect(bandits(n, 'medium')).toBeLessThan(bandits(n, 'hard'))
    }
    expect(bandits(4, 'medium')).toBe(level(4).players[1]!.units.reduce((n, g) => n + g.count, 0))
  })

  it('raids grow with difficulty on bandit levels', () => {
    const percent = (d: 'beginner' | 'medium' | 'hard') => createLevelWorld(level(3), d).raids.banditPercent
    expect([percent('beginner'), percent('medium'), percent('hard')]).toEqual([60, 100, 150])
  })

  it("level 3's first raid follows the difficulty", () => {
    const first = (d: 'beginner' | 'medium' | 'hard') => createLevelWorld(level(3), d).raids.firstTick
    expect([first('beginner'), first('medium'), first('hard')]).toEqual([9600, 6000, 3600])
  })

  it('a level can delay raids but not hasten them', () => {
    const late: Level = { ...level(3), firstRaidTick: 12000 }
    const early: Level = { ...level(3), firstRaidTick: 100 }
    for (const d of DIFFICULTIES) expect(createLevelWorld(late, d).raids.firstTick).toBe(12000)
    expect(DIFFICULTIES.map((d) => createLevelWorld(early, d).raids.firstTick)).toEqual([9600, 6000, 3600])
  })

  it("level 3's time star can be earned by surviving on beginner", () => {
    const l = level(3)
    expect(l.raidInterval).toBe(2400)
    expect(9600 + 4 * 2400 + 3000).toBeLessThanOrEqual(l.stars.underTicks)
  })

  it('every level has star rules', () => {
    for (const l of LEVELS) {
      expect(l.stars.underTicks).toBeGreaterThan(0)
      expect(l.stars.bonusText.length).toBeGreaterThan(0)
      expect(Object.keys(l.stars.bonus).length).toBeGreaterThan(0)
    }
  })

  it('a star bonus naming an unknown building fails, naming the level', () => {
    const bad = { ...level(7), stars: { ...level(7).stars, bonus: { without: 'castle' } } } as unknown as Level
    expect(() => checkLevel(bad)).toThrow("Level 7: unknown building kind 'castle' in the star bonus")
  })

  it('level checks catch typos', () => {
    const five = levelByNumber(5)!
    const bad = (goal: unknown) => () => checkLevel({ ...five, goal } as Level)
    expect(bad({ type: 'train', building: 'castle', count: 5 })).toThrow("Level 5: unknown building 'castle' in the goal")
    expect(bad({ type: 'destroy', kind: 'castle', owner: 1 })).toThrow("Level 5: unknown building 'castle' in the goal")
    expect(bad({ type: 'defeat', players: [] })).toThrow('Level 5: a defeat goal needs at least one player')
    expect(bad({ type: 'gather', amount: 0 })).toThrow("Level 5: a goal's amount must be a whole number above 0")
    expect(bad({ type: 'train', building: 'barracks', count: 2.5 })).toThrow("Level 5: a goal's count must be a whole number above 0")
    expect(bad({ type: 'survive', raids: -1 })).toThrow("Level 5: a goal's raids must be a whole number above 0")
    expect(bad({ type: 'hold', flags: [[10, 10]], radius: 3, ticks: 0 })).toThrow("Level 5: a goal's ticks must be a whole number above 0")
    expect(bad({ type: 'hold', flags: [[10, 10]], radius: 0, ticks: 100 })).toThrow("Level 5: a goal's radius must be a whole number above 0")
  })
})

/** The tile of `type` nearest `from`, by straight-line distance; ties to the smaller y, then x. */
function nearestTile(w: World, type: number, from: TilePoint): TilePoint | null {
  let best: TilePoint | null = null
  let bestD = Infinity
  for (let i = 0; i < w.terrain.tiles.length; i++) {
    if (w.terrain.tiles[i] !== type) continue
    const p = { x: i % w.mapWidth, y: Math.floor(i / w.mapWidth) }
    const d = (p.x - from.x) ** 2 + (p.y - from.y) ** 2
    if (d < bestD) { best = p; bestD = d }
  }
  return best
}

/** The first spot, scanning outward from the player's town center, where player 0 may place `kind`. */
function siteFor(w: World, kind: 'barracks' | 'house'): TilePoint | null {
  const tc = w.buildings.find((b) => b.owner === 0 && b.kind === 'townCenter')!
  for (let r = 4; r < 14; r++) {
    for (let y = tc.y - r; y <= tc.y + r; y++) for (let x = tc.x - r; x <= tc.x + r; x++) {
      if (Math.max(Math.abs(x - tc.x), Math.abs(y - tc.y)) !== r) continue
      if (placementProblem(w, 0, kind, x, y) === null) return { x, y }
    }
  }
  return null
}
