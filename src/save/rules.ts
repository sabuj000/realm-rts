/**
 * The version of the game's rules that a saved game in progress was played
 * under. A game saved under other rules can't be continued faithfully, so it
 * is dropped (progress itself always carries over).
 *
 * Raise it whenever the simulation, the levels or their data change in a way
 * that affects play; `tests/save/rules.test.ts` fails until you do (then run
 * `npm run fingerprint`).
 */

/** Raised when the rules change; see the module comment. */
export const GAME_RULES_VERSION = 1
