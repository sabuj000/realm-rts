/**
 * Commands: the only way players change the game.
 *
 * The interface turns clicks and key presses into `Command` values and hands
 * them to the simulation one tick at a time. Keeping orders as plain data
 * means a game can be replayed from its seed and its list of commands.
 */
import type { BuildingKind } from './buildings.ts'

/** Order some of a player's units to walk to a point. */
export type MoveCommand = {
  readonly type: 'move'
  /** The player giving the order; units owned by anyone else are ignored. */
  readonly player: number
  readonly unitIds: readonly number[]
  /** Destination in tiles; may be fractional, blocked or off the map. */
  readonly target: { readonly x: number; readonly y: number }
}

/** Place a new building and send workers to build it. */
export type BuildCommand = {
  readonly type: 'build'
  readonly player: number
  readonly kind: BuildingKind
  /** Top-left tile of the building. */
  readonly x: number
  readonly y: number
  /** Workers to send; may be empty, leaving the site for later. */
  readonly workerIds: readonly number[]
}

/**
 * Send workers to a building: to help build it if unfinished, or, if it is a
 * finished drop-off, to drop off the loads they carry there.
 */
export type ConstructCommand = {
  readonly type: 'construct'
  readonly player: number
  readonly buildingId: number
  readonly workerIds: readonly number[]
}

/** Send workers to gather from a resource tile or one of the player's farms. */
export type GatherCommand = {
  readonly type: 'gather'
  readonly player: number
  readonly workerIds: readonly number[]
  /** The tile clicked; fractions are dropped. */
  readonly x: number
  readonly y: number
}

/** Any player order. Later tasks and milestones add train and attack. */
export type Command = MoveCommand | BuildCommand | ConstructCommand | GatherCommand
