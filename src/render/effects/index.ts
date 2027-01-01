/**
 * The battlefield effects of a Detailed match, in one place: tracks, dust
 * and mud, sparks, fire and smoke, mist, sun beams, glints on water and
 * colour grading. `MapScene` makes one per match and calls it each frame.
 *
 * What happens and whether the human may see it comes from the pure rules
 * in `src/game/effects.ts`. A frame-rate guard watches the frame times and
 * turns the costliest parts off, one step at a time, never back on within
 * the match. Nothing here exists under Simple graphics.
 */
import type Phaser from 'phaser'
import { burning, effectsOn, fallen, hitsBetween, isMuddy, nextTier, smouldering, type EffectsOn, type Ruin, type Tier } from '../../game/effects.ts'
import type { Fog } from '../../game/fog.ts'
import type { Graphics } from '../../save/progress.ts'
import type { World } from '../../sim/world.ts'
import type { GroundField } from '../ground/model.ts'
import { Atmosphere } from './Atmosphere.ts'
import { Grading } from './Grading.ts'
import { Particles } from './Particles.ts'
import { Tracks } from './Tracks.ts'
import { makeFxTextures } from './textures.ts'

/** Frame times kept for the guard. */
const KEPT_FRAMES = 120

/** What `Effects` needs to know about the match. */
export type EffectsOptions = {
  /** Map size in world pixels. */
  readonly width: number
  readonly height: number
  readonly field: GroundField
  readonly graphics: Graphics
  readonly reducedMotion: boolean
  /** The minimap camera, which must not draw any effect. */
  readonly minimap: Phaser.Cameras.Scene2D.Camera
}

/** Every live effect of one match. */
export class Effects {
  private readonly scene: Phaser.Scene
  private readonly opts: EffectsOptions
  private readonly tracks: Tracks
  private particles: Particles
  private readonly atmosphere: Atmosphere
  private readonly grading: Grading
  private readonly frames: number[] = []
  /** Buildings that fell while burning, smouldering for a while. */
  private ruins: Ruin[] = []
  private tier: Tier = 0
  private on: EffectsOn

  /** Builds the effects for a match; use `createEffects`, which makes none under Simple. */
  constructor(scene: Phaser.Scene, opts: EffectsOptions) {
    this.scene = scene
    this.opts = opts
    makeFxTextures(scene)
    this.on = effectsOn(opts.graphics, opts.reducedMotion, 0)!
    this.tracks = new Tracks(scene, opts.width, opts.height)
    this.hide(this.tracks.texture)
    this.particles = new Particles(scene, this.on.particles, !opts.reducedMotion, this.hide)
    this.atmosphere = new Atmosphere(scene, opts.field, this.hide)
    this.grading = new Grading(scene.cameras.main)
    this.apply()
  }

  /** Keeps `o` off the minimap. */
  private readonly hide = (o: Phaser.GameObjects.GameObject): void => {
    this.opts.minimap.ignore(o)
  }

  /** Switches the parts on or off to match `this.on`. */
  private apply(): void {
    this.atmosphere.set(this.on)
    this.grading.set(this.on)
  }

  /** Where the ground is mud, in world pixels. */
  private readonly muddy = (x: number, y: number): boolean => isMuddy(this.opts.field, x, y)

  /**
   * Unit `id` is drawn with its feet at (x, y); `visible` is false when the
   * human can't see it. Presses tracks and kicks up dust or mud as it walks.
   */
  unitMoved(id: number, x: number, y: number, visible: boolean, timeMs: number): void {
    if (!this.on.tracks) return
    const printed = this.tracks.moved(id, x, y, visible, this.muddy)
    if (printed.length > 0) this.particles.stepped(id, x, y, this.muddy(x, y), timeMs)
  }

  /**
   * Called every frame with the world before and after any ticks this frame
   * (the same object when none ran): sparks where blows landed, fires on
   * badly damaged buildings and the fresh ruins of ones that fell burning, drifting mist, fading tracks and the guard.
   */
  frame(prev: World, next: World, fog: Fog | undefined, deltaMs: number, timeMs: number): void {
    if (prev !== next && fog) {
      this.particles.hits(hitsBetween(prev, next, fog))
      // A ruin keeps its building's id, so its fire carries on without a break, then dies down.
      this.ruins = [...this.ruins.filter((r) => r.untilMs > timeMs), ...fallen(prev, next, fog, timeMs)]
      this.particles.burning([...burning(next, fog), ...smouldering(this.ruins, fog, timeMs)])
      const alive = new Set(next.units.map((u) => u.id))
      this.tracks.keepOnly(alive)
      this.particles.frame(timeMs, alive)
    } else this.particles.frame(timeMs, null)
    this.tracks.tick(timeMs)
    this.atmosphere.frame(timeMs)
    this.guard(deltaMs)
  }

  /** Records the frame time and steps the effects down when frames run slow. */
  private guard(deltaMs: number): void {
    this.frames.push(deltaMs)
    if (this.frames.length > KEPT_FRAMES) this.frames.shift()
    const tier = nextTier(this.tier, this.frames)
    if (tier === this.tier) return
    this.tier = tier
    this.frames.length = 0 // judge the new tier on its own frames
    const on = effectsOn(this.opts.graphics, this.opts.reducedMotion, tier)!
    if (on.particles !== this.on.particles) {
      this.particles.destroy()
      this.particles = new Particles(this.scene, on.particles, !this.opts.reducedMotion, this.hide)
    }
    this.on = on
    this.apply()
  }

  /** The current tier and particle emitter count, for the browser checks (`?debug=1`). */
  get debug(): { readonly tier: Tier; readonly emitters: number } {
    return { tier: this.tier, emitters: this.particles.emitters }
  }

  /** Removes every effect. */
  destroy(): void {
    this.tracks.destroy()
    this.particles.destroy()
    this.atmosphere.destroy()
    this.grading.destroy()
  }
}

/** The effects for a match, or null when the settings want none (Simple graphics). */
export function createEffects(scene: Phaser.Scene, opts: EffectsOptions): Effects | null {
  return effectsOn(opts.graphics, opts.reducedMotion, 0) ? new Effects(scene, opts) : null
}
