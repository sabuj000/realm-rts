/**
 * Draws fog of war: black over unexplored tiles, half-dark grey over explored
 * tiles out of sight. It sits above the ground, buildings and their letters,
 * and below mission marks and units, so a goal is never hidden and the
 * unit layer decides for itself which units to show. The minimap camera sees
 * this layer too.
 */
import type Phaser from 'phaser'
import type { Fog } from '../game/fog.ts'
import { TILE_PX } from './coords.ts'

/** Between building letters (2) and mission marks (2.5). */
const FOG_DEPTH = 2.4
/** How dark explored tiles out of sight are drawn. */
const GREY_ALPHA = 0.5

/** One horizontal stretch of tiles in a row with the same shade. */
export type FogRun = { readonly y: number; readonly x: number; readonly length: number; readonly shade: 'black' | 'grey' }

/** The runs to draw for `fog`, row by row; tiles seen now produce none. Merging runs keeps a redraw to a few hundred rectangles. */
export function fogRuns(fog: Fog): FogRun[] {
  const runs: FogRun[] = []
  if (fog.clear) return runs
  for (let y = 0; y < fog.height; y++) {
    let start = 0
    let shade: FogRun['shade'] | null = null
    for (let x = 0; x <= fog.width; x++) {
      const i = y * fog.width + x
      const here: FogRun['shade'] | null = x === fog.width || fog.visible[i] ? null : fog.explored[i] ? 'grey' : 'black'
      if (here === shade) continue
      if (shade) runs.push({ y, x: start, length: x - start, shade })
      shade = here
      start = x
    }
  }
  return runs
}

/** The fog's graphics in a scene. */
export class FogLayer {
  readonly graphics: Phaser.GameObjects.Graphics

  /** Adds the layer's graphics to `scene`. */
  constructor(scene: Phaser.Scene) {
    this.graphics = scene.add.graphics().setDepth(FOG_DEPTH)
  }

  /** Redraws `fog`; call it only when `updateFog` reported a change. */
  draw(fog: Fog): void {
    const g = this.graphics.clear()
    for (const run of fogRuns(fog)) {
      g.fillStyle(0x000000, run.shade === 'black' ? 1 : GREY_ALPHA)
      g.fillRect(run.x * TILE_PX, run.y * TILE_PX, run.length * TILE_PX, TILE_PX)
    }
  }
}
