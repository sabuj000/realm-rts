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
/** How far apart, in unit radii, units sharing one spot are drawn, so a stack shows as several units. */
const STACK_SPREAD = 0.9

/** Graphics that draw the units every frame. */
export class UnitLayer {
  /** Units as seen by the main camera. */
  readonly onMap: Phaser.GameObjects.Graphics
  /** Unit dots seen only by the minimap camera. */
  readonly onMinimap: Phaser.GameObjects.Graphics

  /** Adds the layer's graphics to `scene`. */
  constructor(scene: Phaser.Scene) {
    // Above the ground and buildings (depths 0–2), below the placement ghost.
    this.onMap = scene.add.graphics().setDepth(3)
    this.onMinimap = scene.add.graphics().setDepth(3)
  }

  /** Redraws all units, blending each unit's position from `previous` to `current` by `alpha` (0 to 1). */
  draw(previous: World, current: World, alpha: number, selected: ReadonlySet<number>): void {
    const before = new Map(previous.units.map((u) => [u.id, u]))
    this.onMap.clear()
    this.onMinimap.clear()
    const drawn = current.units.map((u) => {
      const old = before.get(u.id) ?? u // a unit created this tick has no earlier position
      return { u, x: (old.x + (u.x - old.x) * alpha) * TILE_PX, y: (old.y + (u.y - old.y) * alpha) * TILE_PX }
    })
    // Units may share a spot in the simulation (workers at one tree); fan them out on screen only.
    const stacks = new Map<string, typeof drawn>()
    for (const d of drawn) {
      const key = `${Math.round(d.x)},${Math.round(d.y)}`
      stacks.set(key, [...(stacks.get(key) ?? []), d])
    }
    for (const stack of stacks.values()) {
      if (stack.length < 2) continue
      stack.forEach((d, i) => {
        const spread = statsOf(d.u.kind).radius * TILE_PX * STACK_SPREAD
        const angle = (2 * Math.PI * i) / stack.length
        d.x += Math.cos(angle) * spread
        d.y += Math.sin(angle) * spread
      })
    }
    for (const { u, x, y } of drawn) {
      const radius = statsOf(u.kind).radius * TILE_PX
      const color = PLAYER_COLORS[u.owner] ?? PLAYER_COLORS[0]

      this.onMap.fillStyle(color).fillCircle(x, y, radius)
      this.onMap.lineStyle(2, OUTLINE_COLOR).strokeCircle(x, y, radius)
      if (selected.has(u.id)) this.onMap.lineStyle(2, SELECTED_COLOR).strokeCircle(x, y, radius + 4)
      this.onMinimap.fillStyle(color).fillCircle(x, y, MINIMAP_DOT_PX)
    }
  }
}
