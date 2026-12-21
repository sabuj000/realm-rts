/**
 * Health bars, shared by units and buildings: a thin bar whose colour shows
 * how hurt its owner is.
 */
import type Phaser from 'phaser'

const BACK_COLOR = 0x111827
const HIGH_COLOR = 0x22c55e
const MID_COLOR = 0xeab308
const LOW_COLOR = 0xef4444
/** Bar height in world pixels. */
const BAR_PX = 4

/** The bar colour for `fraction` of full health: green above half, yellow above a quarter, red below. */
export function healthColor(fraction: number): number {
  if (fraction > 0.5) return HIGH_COLOR
  if (fraction > 0.25) return MID_COLOR
  return LOW_COLOR
}

/** Draws a health bar `width` pixels wide with its top-left corner at (x, y). */
export function drawHealthBar(g: Phaser.GameObjects.Graphics, x: number, y: number, width: number, fraction: number): void {
  const f = Math.max(0, Math.min(1, fraction))
  g.fillStyle(BACK_COLOR).fillRect(x - 1, y - 1, width + 2, BAR_PX + 2)
  g.fillStyle(healthColor(f)).fillRect(x, y, width * f, BAR_PX)
}
