/**
 * Simulation timing constants.
 *
 * The game rules advance in fixed steps ("ticks") rather than once per
 * rendered frame, so a battle plays out the same on a fast or slow machine.
 */

/** How many simulation ticks run per second of game time. */
export const TICK_RATE = 20

/** Length of one tick in milliseconds (50 ms at 20 ticks per second). */
export const TICK_MS = 1000 / TICK_RATE
