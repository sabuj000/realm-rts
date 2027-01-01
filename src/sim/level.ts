/**
 * Levels: the campaign's maps, written as data (`src/levels/NN.json`), and
 * the world each one starts as.
 *
 * A level names its seed, its size, every player's start, buildings, units
 * and stock, and its goal. `checkLevel` catches mistakes in a level file
 * (naming the level), and `createLevelWorld` builds the world at tick 0. The
 * same level and difficulty always give the same world.
 */
import unitData from '../data/units.json' with { type: 'json' }
import buildingData from '../data/buildings.json' with { type: 'json' }
import raidData from '../data/raids.json' with { type: 'json' }
import { buildingStats, footprint, withBuildingTiles, type Building, type BuildingKind } from './buildings.ts'
import { settingsOf, type Difficulty } from './difficulty.ts'
import { RESOURCE_KINDS, STARTING_STOCK, type Stock } from './economy.ts'
import { newMission, type Goal } from './mission.ts'
import { RESEARCH_IDS, researchStats, type Age } from './research.ts'
import { createRng, type Rng } from './rng.ts'
import { generateTerrain, isWalkable, type Terrain, type TilePoint } from './terrain.ts'
import { formationTiles, statsOf, type Unit, type UnitKind } from './units.ts'
import { NOTHING, type Opponent, type PlayerState, type World } from './world.ts'

/** A tile on the map: x, then y. */
export type Point = readonly [x: number, y: number]

/** One player's setup in a level. */
export type LevelPlayer = {
  /** The tile the terrain keeps clear and stocks with start resources. */
  readonly start: Point
  /** Players on one team never fight; the human is alone on its team. */
  readonly team: number
  /** True when a computer opponent plays this player, at the chosen difficulty. */
  readonly ai?: boolean
  /** Starting resources; the usual start stock when left out, and missing kinds are 0. */
  readonly stock?: Partial<Stock>
  /** The age this player starts in; Settlement when left out. */
  readonly age?: Age
  /** Finished buildings, by their top-left tile. */
  readonly buildings: readonly { readonly kind: BuildingKind; readonly at: Point }[]
  /** Groups of units, each placed on the free tiles nearest `at`. */
  readonly units: readonly { readonly kind: UnitKind; readonly at: Point; readonly count: number }[]
}

/**
 * A condition on how a game went, used for star bonuses and achievements;
 * every field given must hold. Ticks are game ticks, 20 a second.
 */
export type Check = {
  /** Finished in fewer than this many ticks. */
  readonly underTicks?: number
  readonly lostUnitsAtMost?: number
  readonly lostBuildingsAtMost?: number
  /** Never finished a building of this kind. */
  readonly without?: BuildingKind
  /** Resources delivered, all four kinds together. */
  readonly gatheredAtLeast?: number
  /** Units trained other than workers. */
  readonly soldiersAtLeast?: number
}

/** A level's star rules: one star for winning, one for `underTicks`, one for `bonus`. */
export type StarRules = {
  readonly underTicks: number
  readonly bonus: Check
  /** The bonus in plain words, for the briefing and the result screen. */
  readonly bonusText: string
}

/** A campaign level, as written in its JSON file. */
export type Level = {
  readonly number: number
  readonly title: string
  /** The one idea the level teaches. */
  readonly teaches: string
  /** The briefing, one paragraph per entry. */
  readonly story: readonly string[]
  readonly hint: string
  /** Shown on the result screen. */
  readonly victory: string
  readonly defeat: string
  readonly seed: number
  /** Width and height in tiles. */
  readonly size: Point
  /** Player 0 is the human; bandits, when there are any, are player 1. */
  readonly players: readonly LevelPlayer[]
  /** Ticks between bandit raids; `raids.json`'s when left out. */
  readonly raidInterval?: number
  /** A later first raid than the difficulty's first attack tick; it can delay raids but never bring them earlier (the spec's difficulty table). */
  readonly firstRaidTick?: number
  readonly goal: Goal
  readonly stars: StarRules
}

/** The number of levels in the campaign. */
export const LEVEL_COUNT = 10
const MIN_SIZE = 16
const MAX_SIZE = 256

/** Throws an `Error` naming the level if anything in it is out of place: bad numbers, kinds, points or players. */
export function checkLevel(level: Level): void {
  const fail = (what: string): never => {
    throw new Error(`Level ${level.number}: ${what}`)
  }
  if (!Number.isInteger(level.number) || level.number < 1 || level.number > LEVEL_COUNT) fail(`number must be 1–${LEVEL_COUNT}`)
  const [w, h] = level.size
  for (const n of [w, h]) if (!Number.isInteger(n) || n < MIN_SIZE || n > MAX_SIZE) fail(`size must be ${MIN_SIZE}–${MAX_SIZE}, got ${n}`)
  const onMap = (p: Point, what: string) => {
    if (!Number.isInteger(p[0]) || !Number.isInteger(p[1]) || p[0] < 0 || p[1] < 0 || p[0] >= w || p[1] >= h) fail(`${what} at ${p[0]},${p[1]} is off the map`)
  }
  const human = level.players[0]
  if (!human) fail('player 0 is missing')
  if (human!.ai) fail('player 0 is the human and cannot be ai')
  level.players.forEach((p, i) => {
    onMap(p.start, `player ${i}'s start`)
    for (const b of p.buildings) {
      if (!(b.kind in buildingData.buildings)) fail(`unknown building kind '${b.kind}'`)
      onMap(b.at, b.kind)
    }
    for (const u of p.units) {
      if (!(u.kind in unitData)) fail(`unknown unit kind '${u.kind}'`)
      if (!Number.isInteger(u.count) || u.count < 1) fail(`${u.kind} count must be a whole number above 0`)
      onMap(u.at, u.kind)
    }
  })
  const player = (n: number) => {
    if (!Number.isInteger(n) || n < 0 || n >= level.players.length) fail(`the goal names player ${n}, who is not in the level`)
  }
  const stars = level.stars
  if (!stars || !Number.isInteger(stars.underTicks) || stars.underTicks < 1) fail('stars.underTicks must be a whole number above 0')
  if (!stars.bonusText) fail('stars.bonusText is missing')
  if (Object.keys(stars.bonus ?? {}).length === 0) fail('stars.bonus needs at least one condition')
  if (stars.bonus.without !== undefined && !Object.hasOwn(buildingData.buildings, stars.bonus.without)) fail(`unknown building kind '${stars.bonus.without}' in the star bonus`)
  const goal = level.goal
  if (level.firstRaidTick !== undefined && (!Number.isInteger(level.firstRaidTick) || level.firstRaidTick < 1)) fail('firstRaidTick must be a whole number above 0')
  const building = (kind: string) => {
    if (!Object.hasOwn(buildingData.buildings, kind)) fail(`unknown building '${kind}' in the goal`)
  }
  const count = (field: string, n: number) => {
    if (!Number.isInteger(n) || n < 1) fail(`a goal's ${field} must be a whole number above 0`)
  }
  if (goal.type === 'gather') count('amount', goal.amount)
  if (goal.type === 'train') {
    building(goal.building)
    count('count', goal.count)
  }
  if (goal.type === 'survive') count('raids', goal.raids)
  if (goal.type === 'destroy') {
    building(goal.kind)
    player(goal.owner)
  }
  if (goal.type === 'hold') {
    count('ticks', goal.ticks)
    count('radius', goal.radius)
  }
  if (goal.type === 'defeat' && goal.players.length === 0) fail('a defeat goal needs at least one player')
  if (goal.type === 'defeat') goal.players.forEach(player)
  if (goal.type === 'hold') goal.flags.forEach((f) => onMap(f, 'flag'))
  if (goal.type === 'escort') {
    const [x, y, rw, rh] = goal.to
    onMap([x, y], 'escort target')
    onMap([x + rw - 1, y + rh - 1], 'escort target')
  }
}

/** The points the terrain must keep clear and reachable besides the starts: everything placed, and the goal's places. */
function keepPoints(level: Level): TilePoint[] {
  const points: TilePoint[] = []
  for (const p of level.players) {
    for (const b of p.buildings) points.push({ x: b.at[0], y: b.at[1] })
    for (const u of p.units) points.push({ x: u.at[0], y: u.at[1] })
  }
  const goal = level.goal
  if (goal.type === 'hold') for (const [x, y] of goal.flags) points.push({ x, y })
  if (goal.type === 'escort') points.push({ x: goal.to[0] + Math.floor(goal.to[2] / 2), y: goal.to[1] + Math.floor(goal.to[3] / 2) })
  return points
}

/** Every age-advance research up to and including `age`, so a player starting in a later age has them done. */
const advancesTo = (age: Age) => RESEARCH_IDS.filter((id) => {
  const to = researchStats(id).advancesTo
  return to !== undefined && to <= age
})

/** The ground of `level`, generated from `rng` as a fresh game does. */
function terrainFrom(level: Level, rng: Rng): Terrain {
  const [width, height] = level.size
  const point = (p: Point): TilePoint => ({ x: p[0], y: p[1] })
  return generateTerrain(width, height, rng, point(level.players[0]!.start), level.players.slice(1).map((p) => point(p.start)), keepPoints(level))
}

/** The ground of `level` before any building stands on it: what its map looks like, for the menu's map strip. */
export function levelTerrain(level: Level): Terrain {
  return terrainFrom(level, createRng(level.seed))
}

/** The world at tick 0 for `level`, with computer players at `difficulty`. Throws if the level is faulty or something placed is blocked. */
export function createLevelWorld(level: Level, difficulty: Difficulty): World {
  checkLevel(level)
  const settings = settingsOf(difficulty)
  const [width, height] = level.size
  const point = (p: Point): TilePoint => ({ x: p[0], y: p[1] })
  const rng = createRng(level.seed)
  // The world keeps the random state the terrain leaves, so the ground comes from this same source.
  let terrain = terrainFrom(level, rng)

  // Every building gets its id before any unit, so both lists come out sorted by id.
  let nextId = 1
  const buildings: Building[] = []
  const units: Unit[] = []
  level.players.forEach((p, owner) => {
    for (const { kind, at } of p.buildings) {
      const stats = buildingStats(kind)
      const b: Building = { id: nextId++, owner, kind, x: at[0], y: at[1], progress: stats.buildTicks, queue: [], hp: stats.hp, ...(stats.food > 0 ? { food: stats.food } : {}) }
      const rect = footprint(b)
      for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) {
        if (!isWalkable(terrain, x, y)) throw new Error(`Level ${level.number}: ${kind} at ${at[0]},${at[1]} is blocked`)
      }
      terrain = withBuildingTiles(terrain, rect)
      buildings.push(b)
    }
  })
  level.players.forEach((p, owner) => {
    for (const group of p.units) {
      const { kind, at } = group
      // Bandits (neither the human nor a computer opponent) grow and shrink with the difficulty.
      const count = owner === 0 || p.ai ? group.count : Math.max(1, Math.round((group.count * settings.banditPercent) / 100))
      const tiles = formationTiles(terrain, point(at), count, point(at))
      if (tiles.length < count) throw new Error(`Level ${level.number}: no room for ${count} ${kind} at ${at[0]},${at[1]}`)
      for (const t of tiles) {
        units.push({ id: nextId++, owner, kind, x: t.x + 0.5, y: t.y + 0.5, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(kind).hp })
      }
    }
  })

  const players: PlayerState[] = level.players.map((p) => {
    const base: Stock = p.stock ? { ...NOTHING, ...p.stock } : STARTING_STOCK
    const stock = p.ai
      ? (Object.fromEntries(RESOURCE_KINDS.map((k) => [k, Math.floor((base[k] * settings.startStockPercent) / 100)])) as Stock)
      : base
    const age = p.age ?? 0
    return { stock, gatherPercent: p.ai ? settings.gatherPercent : 100, age, researched: advancesTo(age), gathered: NOTHING, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [] }
  })
  const opponents: Opponent[] = []
  level.players.forEach((p, player) => {
    if (p.ai) opponents.push({ player, difficulty, wave: 0, nextAttackTick: settings.firstAttackTick })
  })

  return {
    tick: 0,
    seed: level.seed,
    rngState: rng.state(),
    mapWidth: width,
    mapHeight: height,
    terrain,
    units,
    buildings,
    players,
    nextId,
    taken: new Map(),
    shots: [],
    opponents,
    teams: level.players.map((p) => p.team),
    raids: { firstTick: Math.max(level.firstRaidTick ?? 0, settings.firstAttackTick), interval: level.raidInterval ?? raidData.interval, banditPercent: settings.banditPercent },
    mission: newMission(level.goal),
    difficulty,
  }
}
