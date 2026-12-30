/**
 * Player colours, shared by everything that draws a player's units and
 * buildings: blue for the human, red for player 1, amber for player 2.
 */

/** Fill colour per player number. */
export const PLAYER_COLORS: readonly number[] = [0x3b82f6, 0xef4444, 0xf59e0b]

/** The colour for `owner`, falling back to the human's for an unknown player. */
export const colorOf = (owner: number): number => PLAYER_COLORS[owner] ?? PLAYER_COLORS[0]!
