/**
 * The world: the complete state of one game, and the rule that advances it.
 *
 * Worlds are immutable values. `step` returns a new world instead of changing
 * the old one, so any past state can be kept for replays or debugging, and two
 * runs from the same seed can be compared with a plain equality check.
 */
import { createRng, restoreRng } from './rng.ts'
import { settingsOf, type Difficulty } from './difficulty.ts'
import { RESOURCE_KINDS, STARTING_STOCK, type Stock } from './economy.ts'
import {
  advanceConstruction, advanceTraining, applyBuild, applyCancelTrain, applyConstruct, applyTrain, footprint, isComplete, startingBuildings,
  withBuildingTiles, type Building, type BuildingKind,
} from './buildings.ts'
import { advanceCombat, applyAttack, type Shot } from './combat.ts'
import { advanceHealing } from './healing.ts'
import type { Command } from './commands.ts'
import { advanceGathering, applyDeliver, applyGather } from './gathering.ts'
import { ENEMY_START, generateTerrain, PLAYER_START, type Terrain } from './terrain.ts'
import { opponentCommands } from './ai/opponent.ts'
import { applyResearch, type Age, type ResearchId } from './research.ts'
import { advanceRaids } from './raids.ts'
import { advanceMission, type Mission } from './mission.ts'
import { applyCheat, type CheatId } from './cheats.ts'
import { applyMove, moveUnits, startingUnits, type Unit, type UnitKind } from './units.ts'
import raidData from '../data/raids.json' with { type: 'json' }

export { hostile } from './teams.ts'

/** Smallest and largest allowed map side, in tiles. */
const MIN_MAP_SIZE = 16
const MAX_MAP_SIZE = 256

/** The complete state of one game at one tick. */
export type World = {
  /** Number of ticks run since the game started. */
  readonly tick: number
  /** The seed the game started from. */
  readonly seed: number
  /** Saved random number generator state; restore it with `restoreRng`. */
  readonly rngState: number
  /** Map width in tiles. */
  readonly mapWidth: number
  /** Map height in tiles. */
  readonly mapHeight: number
  /** The ground; generated from the seed, then changed (by copying) as buildings go up and resources run out. */
  readonly terrain: Terrain
  /** Every unit on the map, sorted by id. */
  readonly units: readonly Unit[]
  /** Every building, finished or not, sorted by id. */
  readonly buildings: readonly Building[]
  /** Per-player state, indexed by player number; player 0 is the human. */
  readonly players: readonly PlayerState[]
  /** The next unused id for a unit or building. */
  readonly nextId: number
  /** Amount already gathered from each resource tile, by tile index; untouched tiles are absent. */
  readonly taken: ReadonlyMap<number, number>
  /** Ranged strikes made on the last tick, for drawing only. */
  readonly shots: readonly Shot[]
  /** The computer opponents and what they are planning; empty on maps with no enemy. */
  readonly opponents: readonly Opponent[]
  /** The team of each player, by player number; players on one team never fight each other. */
  readonly teams: readonly number[]
  /** When bandit raids leave the camp: the first raid's tick and the ticks between raids. */
  readonly raids: { readonly firstTick: number; readonly interval: number; readonly banditPercent: number }
  /** The level's goal and how it stands; null in free play. */
  readonly mission: Mission | null
  /** The difficulty the game is played at; it also scales bandits on levels with no computer opponent. */
  readonly difficulty: Difficulty
}

/** A computer-controlled player and the state of its attack plan. */
export type Opponent = {
  readonly player: number
  readonly difficulty: Difficulty
  /** Attack waves sent so far. */
  readonly wave: number
  /** The earliest tick the next wave may leave. */
  readonly nextAttackTick: number
}

/** What one player owns besides units and buildings. */
export type PlayerState = {
  readonly stock: Stock
  /** What this player's deliveries are worth, as a percentage of the load; 100 for the human. */
  readonly gatherPercent: number
  /** The age this player has reached. */
  readonly age: Age
  /** Research this player has finished, in the order it finished. */
  readonly researched: readonly ResearchId[]
  /** Everything this player has delivered to a drop-off since the start, before anything is spent. */
  readonly gathered: Stock
  /** Units that finished training, by kind. */
  readonly trained: Readonly<Partial<Record<UnitKind, number>>>
  /** This player's units killed so far. */
  readonly lostUnits: number
  /** This player's buildings destroyed so far; a farm that runs out is not lost. */
  readonly lostBuildings: number
  /** Buildings this player finished, by kind; those a level starts with don't count. */
  readonly built: Readonly<Partial<Record<BuildingKind, number>>>
  /** Cheat codes this player used, each once, in the order first used; any at all means the game earns nothing. */
  readonly cheats: readonly CheatId[]
}

/** No resources: where each player's `gathered` tally starts. */
export const NOTHING: Stock = { food: 0, wood: 0, gold: 0, stone: 0 }

/** Settings for a new game. */
export type WorldConfig = {
  seed: number
  mapWidth: number
  mapHeight: number
  /** How the computer opponent plays; Medium when left out. */
  difficulty?: Difficulty
}

/** Throws a `RangeError` unless `size` is a whole number of tiles in the allowed range. */
function assertMapSize(name: string, size: number): void {
  if (!Number.isInteger(size) || size < MIN_MAP_SIZE || size > MAX_MAP_SIZE) {
    throw new RangeError(`${name} must be a whole number from ${MIN_MAP_SIZE} to ${MAX_MAP_SIZE}, got ${size}`)
  }
}

/** Creates the world at tick 0. Throws `RangeError` for an invalid map size. */
export function createWorld(config: WorldConfig): World {
  assertMapSize('mapWidth', config.mapWidth)
  assertMapSize('mapHeight', config.mapHeight)
  const rng = createRng(config.seed)
  // Terrain draws from the same generator first, so the seed alone decides the map.
  const enemy = ENEMY_START(config.mapWidth, config.mapHeight)
  const units = startingUnits(enemy)
  const buildings = startingBuildings(units.filter((u) => u.owner === 0).length + 1, enemy)
  const difficulty = config.difficulty ?? 'medium'
  const settings = settingsOf(difficulty)
  const enemyStock = Object.fromEntries(
    RESOURCE_KINDS.map((k) => [k, Math.floor((STARTING_STOCK[k] * settings.startStockPercent) / 100)]),
  ) as Stock
  let terrain = generateTerrain(config.mapWidth, config.mapHeight, rng, PLAYER_START, enemy ? [enemy] : [])
  for (const b of buildings) terrain = withBuildingTiles(terrain, footprint(b))
  return {
    tick: 0,
    seed: config.seed,
    rngState: rng.state(),
    mapWidth: config.mapWidth,
    mapHeight: config.mapHeight,
    terrain,
    units,
    buildings,
    players: [
      { stock: STARTING_STOCK, gatherPercent: 100, age: 0, researched: [], gathered: NOTHING, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [] },
      { stock: enemyStock, gatherPercent: settings.gatherPercent, age: 0, researched: [], gathered: NOTHING, trained: {}, lostUnits: 0, lostBuildings: 0, built: {}, cheats: [] },
    ],
    nextId: Math.max(...units.map((u) => u.id), ...buildings.map((b) => b.id)) + 1,
    taken: new Map(),
    shots: [],
    opponents: enemy ? [{ player: 1, difficulty, wave: 0, nextAttackTick: settings.firstAttackTick }] : [],
    teams: [0, 1],
    raids: { firstTick: settings.firstAttackTick, interval: raidData.interval, banditPercent: settings.banditPercent },
    mission: null,
    difficulty,
  }
}

/** Applies one player order; invalid orders return the world unchanged. */
function applyCommand(world: World, command: Command): World {
  switch (command.type) {
    case 'move':
    case 'attackMove':
      return { ...world, units: applyMove(world.units, world.terrain, command) }
    case 'build':
      return applyBuild(world, command)
    case 'construct': {
      const b = world.buildings.find((b) => b.id === command.buildingId)
      return b && isComplete(b) ? applyDeliver(world, command) : applyConstruct(world, command)
    }
    case 'gather':
      return applyGather(world, command)
    case 'train':
      return applyTrain(world, command)
    case 'cancelTrain':
      return applyCancelTrain(world, command)
    case 'attack':
      return applyAttack(world, command)
    case 'research':
      return applyResearch(world, command)
    case 'cheat':
      return applyCheat(world, command)
    default:
      return world // an unknown order, e.g. from an old replay, changes nothing
  }
}

/**
 * Returns the world one tick later: applies `commands` in order, then
 * construction, then gathering, then training, then raids, then combat, then moves every unit. Never changes its argument.
 */
export function step(world: World, commands: readonly Command[] = []): World {
  const rng = restoreRng(world.rngState)
  // No rule needs randomness yet; drawing one number per tick proves the
  // generator state is carried from tick to tick.
  rng.next()
  let next = world
  for (const command of commands) next = applyCommand(next, command)
  // The computer opponents decide after the human's orders, with the same generator, so a replay matches exactly.
  const ai = opponentCommands(next, rng)
  next = ai.world
  for (const command of ai.commands) next = applyCommand(next, command)
  next = advanceHealing(advanceCombat(advanceRaids(advanceTraining(advanceGathering(advanceConstruction(next))))))
  return advanceMission({ ...next, tick: world.tick + 1, rngState: rng.state(), units: moveUnits(next.units, next.terrain) })
}
