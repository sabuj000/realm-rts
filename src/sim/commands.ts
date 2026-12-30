/**
 * Commands: the only way players change the game.
 *
 * The interface turns clicks and key presses into `Command` values and hands
 * them to the simulation one tick at a time. Keeping orders as plain data
 * means a game can be replayed from its seed and its list of commands.
 */
import type { BuildingKind } from './buildings.ts'
import type { Target } from './combat.ts'
import type { UnitKind } from './units.ts'
import type { ResearchId } from './research.ts'
import type { CheatId } from './cheats.ts'

/** Order some of a player's units to walk to a point. */
export type MoveCommand = {
  readonly type: 'move'
  /** The player giving the order; units owned by anyone else are ignored. */
  readonly player: number
  readonly unitIds: readonly number[]
  /** Destination in tiles; may be fractional, blocked or off the map. */
  readonly target: { readonly x: number; readonly y: number }
}

/**
 * Order some of a player's units to walk to a point, fighting any enemy they
 * see on the way. Workers in the group just walk.
 */
export type AttackMoveCommand = {
  readonly type: 'attackMove'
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

/** Queue a unit at one of the player's finished buildings; the cost is paid now. */
export type TrainCommand = {
  readonly type: 'train'
  readonly player: number
  readonly buildingId: number
  readonly kind: UnitKind
}

/** Remove an item from a building's training queue and refund its cost in full. */
export type CancelTrainCommand = {
  readonly type: 'cancelTrain'
  readonly player: number
  readonly buildingId: number
  /** Position in the queue; 0 is the unit being trained now. */
  readonly index: number
}

/** Order some of a player's units to attack an enemy unit or building. */
export type AttackCommand = {
  readonly type: 'attack'
  readonly player: number
  readonly unitIds: readonly number[]
  readonly target: Target
}

/** Any player order. */
/** Starts a research (an upgrade or an age advance) at one of the player's buildings. */
export type ResearchCommand = {
  readonly type: 'research'
  readonly player: number
  readonly buildingId: number
  readonly research: ResearchId
}

/** Use a cheat code; see `src/sim/cheats.ts`. */
export type CheatCommand = {
  readonly type: 'cheat'
  readonly player: number
  readonly cheat: CheatId
}

export type Command =
  | MoveCommand
  | AttackMoveCommand
  | BuildCommand
  | ConstructCommand
  | GatherCommand
  | TrainCommand
  | CancelTrainCommand
  | AttackCommand
  | ResearchCommand
  | CheatCommand
