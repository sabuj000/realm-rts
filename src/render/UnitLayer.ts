/**
 * Draws units: coloured circles on the map, with a white ring when selected,
 * and larger dots that only the minimap shows.
 *
 * Positions are blended between the previous and current tick, because the
 * simulation runs 20 times a second but the screen redraws about 60 times.
 */
import Phaser from 'phaser'
import type { World } from '../sim/world.ts'
import { statsOf } from '../sim/units.ts'
import { TILE_PX } from './coords.ts'

/** Fill colour per player. */
const PLAYER_COLORS = [0x3b82f6, 0xef4444] as const
const OUTLINE_COLOR = 0x111827
const SELECTED_COLOR = 0xffffff
/** Minimap dot radius in world pixels; large enough to show up when the minimap shrinks the map about 10 times. */
const MINIMAP_DOT_PX = 28

/** Graphics that draw the units every frame. */
export class UnitLayer {
  /** Units as seen by the main camera. */
  readonly onMap: Phaser.GameObjects.Graphics
  /** Unit dots seen only by the minimap camera. */
  readonly onMinimap: Phaser.GameObjects.Graphics

  /** Adds the layer's graphics to `scene`. */
  constructor(scene: Phaser.Scene) {
    this.onMap = scene.add.graphics()
    this.onMinimap = scene.add.graphics()
  }

  /** Redraws all units, blending each unit's position from `previous` to `current` by `alpha` (0 to 1). */
  draw(previous: World, current: World, alpha: number, selected: ReadonlySet<number>): void {
    const before = new Map(previous.units.map((u) => [u.id, u]))
    this.onMap.clear()
    this.onMinimap.clear()
    for (const u of current.units) {
      const old = before.get(u.id) ?? u // a unit created this tick has no earlier position
      const x = (old.x + (u.x - old.x) * alpha) * TILE_PX
      const y = (old.y + (u.y - old.y) * alpha) * TILE_PX
      const radius = statsOf(u.kind).radius * TILE_PX
      const color = PLAYER_COLORS[u.owner] ?? PLAYER_COLORS[0]

      this.onMap.fillStyle(color).fillCircle(x, y, radius)
      this.onMap.lineStyle(2, OUTLINE_COLOR).strokeCircle(x, y, radius)
      if (selected.has(u.id)) this.onMap.lineStyle(2, SELECTED_COLOR).strokeCircle(x, y, radius + 4)
      this.onMinimap.fillStyle(color).fillCircle(x, y, MINIMAP_DOT_PX)
    }
  }
}
