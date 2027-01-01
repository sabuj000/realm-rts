/**
 * Tracks: where a unit the human can see walks, faint dark prints are
 * pressed into one map-sized texture, so busy paths wear darker. Every few
 * seconds the whole texture fades a little, so a trail nobody walks again
 * is gone in about a minute and long matches never grow black roads.
 */
import type Phaser from 'phaser'
import { trailPoints } from '../../game/effects.ts'
import { FX } from './textures.ts'

/** Pixels between prints. */
const SPACING_PX = 4
/** A jump longer than this in one frame (unstacking, a unit seen again) leaves no trail. */
const MAX_STEP_PX = 48
/** How often the trails fade, and by how much: an unwalked trail keeps about 14% after a minute. */
const FADE_EVERY_MS = 5000
const FADE_ALPHA = 0.15
/** After a long pause (a hidden tab), at most this many fades at once. */
const MAX_FADES = 12
/** One print: faint, earth-dark, a small flat oval along the way of walking. */
const PRINT = { alpha: 0.09, tint: 0x2a1c10, scaleX: 0.22, scaleY: 0.13 }
/** Prints in mud are darker. */
const MUD_PRINT = { ...PRINT, alpha: 0.14, tint: 0x1e140a }

/** The trail texture and where each visible unit last stood. */
export class Tracks {
  /** The map-sized texture the prints are pressed into. */
  readonly texture: Phaser.GameObjects.RenderTexture
  private readonly eraser: Phaser.GameObjects.Image
  private readonly last = new Map<number, { x: number; y: number }>()
  private lastFade: number | null = null

  /** Adds an empty trail texture of `width`×`height` world pixels to `scene`. */
  constructor(scene: Phaser.Scene, width: number, height: number) {
    this.texture = scene.add.renderTexture(0, 0, width, height).setOrigin(0).setDepth(0.2)
    // A full-size, faint white sheet: erasing with it takes the same share off every print.
    this.eraser = scene.make.image({ key: FX.white, add: false }).setOrigin(0).setDisplaySize(width, height).setAlpha(FADE_ALPHA)
  }

  /**
   * Unit `id` is drawn at (x, y); `visible` is false when the human can't
   * see it, which forgets where it was, so it leaves no trail across ground
   * it crossed unseen. Returns the print points laid this time.
   */
  moved(id: number, x: number, y: number, visible: boolean, muddy: (x: number, y: number) => boolean): readonly { x: number; y: number }[] {
    if (!visible) {
      this.last.delete(id)
      return []
    }
    const prev = this.last.get(id)
    if (!prev) {
      this.last.set(id, { x, y })
      return []
    }
    const step = Math.hypot(x - prev.x, y - prev.y)
    if (step > MAX_STEP_PX) {
      this.last.set(id, { x, y })
      return []
    }
    const points = trailPoints(prev, { x, y }, SPACING_PX)
    if (points.length === 0) return points
    const angle = (Math.atan2(y - prev.y, x - prev.x) * 180) / Math.PI
    for (const p of points) this.texture.stamp(FX.soft, undefined, p.x, p.y, { ...(muddy(p.x, p.y) ? MUD_PRINT : PRINT), angle })
    // Keep the leftover under a full step, so slow walkers still print.
    this.last.set(id, points[points.length - 1]!)
    return points
  }

  /** Forgets units that are gone. */
  keepOnly(alive: ReadonlySet<number>): void {
    for (const id of this.last.keys()) if (!alive.has(id)) this.last.delete(id)
  }

  /**
   * Every few seconds of real time (`timeMs`, the scene clock) all trails
   * fade a little. Real time, not summed frame times: Phaser caps each
   * frame's delta, so on a slow machine those run behind the clock.
   */
  tick(timeMs: number): void {
    if (this.lastFade === null) this.lastFade = timeMs
    const due = Math.floor((timeMs - this.lastFade) / FADE_EVERY_MS)
    if (due <= 0) return
    this.lastFade += due * FADE_EVERY_MS
    for (let i = 0; i < Math.min(due, MAX_FADES); i++) this.texture.erase(this.eraser)
  }

  /** Removes the texture. */
  destroy(): void {
    this.texture.destroy()
    this.eraser.destroy()
  }
}
