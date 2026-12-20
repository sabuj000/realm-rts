/**
 * The world: the complete state of one game, and the rule that advances it.
 *
 * Worlds are immutable values. `step` returns a new world instead of changing
 * the old one, so any past state can be kept for replays or debugging, and two
 * runs from the same seed can be compared with a plain equality check.
 * Later milestones add units, buildings, resources and player commands.
 */
import { createRng, restoreRng } from './rng.ts'
import type { Command } from './commands.ts'
import { generateTerrain, PLAYER_START, type Terrain } from './terrain.ts'
import { applyMove, moveUnits, startingUnits, type Unit } from './units.ts'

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
  /** The ground; generated from the seed and never changed during a game. */
  readonly terrain: Terrain
  /** Every unit on the map, sorted by id. */
  readonly units: readonly Unit[]
}

/** Settings for a new game. */
export type WorldConfig = {
  seed: number
  mapWidth: number
  mapHeight: number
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
  const terrain = generateTerrain(config.mapWidth, config.mapHeight, rng, PLAYER_START)
  return {
    tick: 0,
    seed: config.seed,
    rngState: rng.state(),
    mapWidth: config.mapWidth,
    mapHeight: config.mapHeight,
    terrain,
    units: startingUnits(),
  }
}

/**
 * Returns the world one tick later: applies `commands` in order, then moves
 * every unit. Never changes its argument.
 */
export function step(world: World, commands: readonly Command[] = []): World {
  const rng = restoreRng(world.rngState)
  // No rule needs randomness yet; drawing one number per tick proves the
  // generator state is carried from tick to tick.
  rng.next()
  let units = world.units
  for (const command of commands) units = applyMove(units, world.terrain, command)
  return { ...world, tick: world.tick + 1, rngState: rng.state(), units: moveUnits(units) }
}
