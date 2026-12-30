/**
 * Player colours, shared by everything that draws a player's units and
 * buildings. Player 0, the human, is drawn in their chosen banner colour;
 * player 1 is red and player 2 amber.
 */

/** Fill colour per player number, with the default blue banner. */
export const PLAYER_COLORS: readonly number[] = [0x3b82f6, 0xef4444, 0xf59e0b]

/** The colours per player when the human flies `banner`. */
export function paletteFor(banner: number): readonly number[] {
  return [banner, ...PLAYER_COLORS.slice(1)]
}

/** The colour for `owner` in `palette`, falling back to the human's for an unknown player. */
export const colorOf = (owner: number, palette: readonly number[] = PLAYER_COLORS): number => palette[owner] ?? palette[0]!
