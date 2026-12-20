/**
 * Coordinate conversions for the renderer: world pixels, tiles and the minimap.
 * Pure functions (no Phaser import), so they are tested directly.
 */

/** Size of one map tile on screen at zoom 1, in pixels. */
export const TILE_PX = 32

/** Converts a world-pixel position to tile coordinates (fractional). */
export function worldPxToTile(px: { x: number; y: number }): { x: number; y: number } {
  return { x: px.x / TILE_PX, y: px.y / TILE_PX }
}

/**
 * Converts a click on the minimap to the world-pixel point it shows.
 * The map is scaled to fit the square minimap by its longer side, from the
 * top-left corner; clicks outside the drawn map are clamped to its edge.
 */
export function minimapToWorldPx(
  click: { x: number; y: number },
  minimap: { x: number; y: number; size: number },
  mapTiles: { width: number; height: number },
): { x: number; y: number } {
  const pxPerTile = minimap.size / Math.max(mapTiles.width, mapTiles.height)
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v))
  return {
    x: clamp(((click.x - minimap.x) / pxPerTile) * TILE_PX, mapTiles.width * TILE_PX),
    y: clamp(((click.y - minimap.y) / pxPerTile) * TILE_PX, mapTiles.height * TILE_PX),
  }
}
