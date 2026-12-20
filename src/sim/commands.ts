/**
 * Commands: the only way players change the game.
 *
 * The interface turns clicks and key presses into `Command` values and hands
 * them to the simulation one tick at a time. Keeping orders as plain data
 * means a game can be replayed from its seed and its list of commands.
 */

/** Order some of a player's units to walk to a point. */
export type MoveCommand = {
  readonly type: 'move'
  /** The player giving the order; units owned by anyone else are ignored. */
  readonly player: number
  readonly unitIds: readonly number[]
  /** Destination in tiles; may be fractional, blocked or off the map. */
  readonly target: { readonly x: number; readonly y: number }
}

/** Any player order. Later milestones add build, train, gather and attack. */
export type Command = MoveCommand
