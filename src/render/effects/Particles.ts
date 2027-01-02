/**
 * Particles: dust kicked up at the feet of walking units (wet earth flecks
 * instead where the ground is mud), sparks where a blow lands, and fire,
 * embers, smoke and a ground glow on each badly damaged building and on
 * the fresh ruins of those that fell burning.
 *
 * The rules in `src/game/effects.ts` say where and whether the human may
 * see each one; this only draws them. `share` (0 to 1) scales how many are
 * emitted, for the frame-rate guard; at 0 there are no emitters at all and
 * a burning building keeps only its steady glow.
 */
import type Phaser from 'phaser'
import type { Hit } from '../../game/effects.ts'
import { FX } from './textures.ts'

/** Milliseconds between puffs of dust at one unit's feet. */
const DUST_EVERY_MS = 120
/** Sparks per landed blow. */
const SPARKS_PER_HIT = 10

/** One burning building's emitters and glow. */
type Fire = { readonly glow: Phaser.GameObjects.Image; readonly smoke?: Phaser.GameObjects.Particles.ParticleEmitter; readonly embers?: Phaser.GameObjects.Particles.ParticleEmitter }

/** The battlefield's particle emitters. */
export class Particles {
  private readonly scene: Phaser.Scene
  private readonly hide: (o: Phaser.GameObjects.GameObject) => void
  private readonly share: number
  private readonly dust: Phaser.GameObjects.Particles.ParticleEmitter | null
  private readonly mud: Phaser.GameObjects.Particles.ParticleEmitter | null
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter | null
  private readonly fires = new Map<number, Fire>()
  private readonly lastPuff = new Map<number, number>()
  private readonly animateGlow: boolean

  /**
   * Adds the emitters to `scene`, each passed to `hide` (the minimap camera
   * ignores them). `share` of 0 makes none; `animateGlow` false keeps fire
   * glows still (reduced motion).
   */
  constructor(scene: Phaser.Scene, share: number, animateGlow: boolean, hide: (o: Phaser.GameObjects.GameObject) => void) {
    this.scene = scene
    this.share = share
    this.hide = hide
    this.animateGlow = animateGlow
    if (share <= 0) {
      this.dust = this.mud = this.sparks = null
      return
    }
    this.dust = this.add(scene.add.particles(0, 0, FX.soft, {
      emitting: false, lifespan: { min: 700, max: 1300 }, speed: { min: 4, max: 18 }, angle: { min: 180, max: 360 },
      scale: { start: 0.15, end: 0.6 }, alpha: { start: 0.5, end: 0 }, tint: [0xb59f78, 0xa08a66, 0x8c7a5c], gravityY: -6,
    }).setDepth(0.9))
    this.mud = this.add(scene.add.particles(0, 0, FX.soft, {
      emitting: false, lifespan: 500, speed: { min: 30, max: 70 }, angle: { min: 220, max: 320 }, gravityY: 240,
      scale: { start: 0.09, end: 0.05 }, alpha: { start: 0.9, end: 0.6 }, tint: 0x3a2e20,
    }).setDepth(0.9))
    this.sparks = this.add(scene.add.particles(0, 0, FX.spark, {
      emitting: false, lifespan: { min: 150, max: 380 }, speed: { min: 60, max: 180 }, angle: { min: 200, max: 340 },
      scale: { start: 1.6, end: 0.3 }, alpha: { start: 1, end: 0 }, tint: [0xffe08a, 0xffb347, 0xfff3c4], blendMode: 'ADD', gravityY: 260,
    }).setDepth(2.25))
  }

  /** Hides `o` from the minimap and returns it. */
  private add<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.hide(o)
    return o
  }

  /** `count` scaled by the share, at least one while any are wanted. */
  private scaled(count: number): number {
    return Math.max(1, Math.round(count * this.share))
  }

  /** A visible unit stepped at (x, y) at `timeMs`: a puff of dust, or mud where `muddy`. */
  stepped(id: number, x: number, y: number, muddy: boolean, timeMs: number): void {
    if (!this.dust || !this.mud) return
    const last = this.lastPuff.get(id)
    if (last !== undefined && timeMs - last < DUST_EVERY_MS) return
    this.lastPuff.set(id, timeMs)
    if (muddy) this.mud.emitParticleAt(x, y, this.scaled(2))
    else this.dust.emitParticleAt(x, y, this.scaled(2))
  }

  /** Sparks at every landed blow. */
  hits(hits: readonly Hit[]): void {
    if (!this.sparks) return
    for (const h of hits) this.sparks.emitParticleAt(h.x, h.y, this.scaled(SPARKS_PER_HIT))
  }

  /** Makes the fires match the buildings burning now: new ones start, put-out or destroyed ones stop. */
  burning(list: readonly { readonly id: number; readonly x: number; readonly y: number; readonly size: number }[]): void {
    const now = new Set(list.map((b) => b.id))
    for (const [id, fire] of this.fires) {
      if (now.has(id)) continue
      fire.glow.destroy()
      fire.smoke?.destroy()
      fire.embers?.destroy()
      this.fires.delete(id)
    }
    for (const b of list) {
      if (this.fires.has(b.id)) continue
      const spread = (b.size * 32) / 3
      const glow = this.add(this.scene.add.image(b.x, b.y + spread / 2, FX.soft).setScale(1.1 * b.size / 2, 0.7 * b.size / 2)
        .setTint(0xff7a1a).setAlpha(0.5).setBlendMode('ADD').setDepth(0.25))
      if (this.share <= 0) {
        this.fires.set(b.id, { glow })
        continue
      }
      const smoke = this.add(this.scene.add.particles(b.x, b.y - spread / 2, FX.soft, {
        frequency: 70 / this.share, lifespan: { min: 2600, max: 4200 }, speedY: { min: -46, max: -30 }, speedX: { min: 8, max: 20 },
        scale: { start: 0.25, end: 1.8 }, alpha: { start: 0.7, end: 0 }, tint: [0x35302b, 0x4a443e, 0x625b54], rotate: { min: 0, max: 360 },
        emitZone: { type: 'random', source: { getRandomPoint: (p: Phaser.Types.Math.Vector2Like) => this.around(p, spread) } },
      }).setDepth(2.2))
      const embers = this.add(this.scene.add.particles(b.x, b.y - spread / 3, FX.spark, {
        frequency: 60 / this.share, lifespan: { min: 600, max: 1400 }, speedY: { min: -70, max: -30 }, speedX: { min: -12, max: 12 },
        scale: { start: 0.8, end: 0 }, alpha: { start: 1, end: 0 }, tint: [0xff7a1a, 0xffc14d], blendMode: 'ADD',
        emitZone: { type: 'random', source: { getRandomPoint: (p: Phaser.Types.Math.Vector2Like) => this.around(p, spread) } },
      }).setDepth(2.21))
      this.fires.set(b.id, { glow, smoke, embers })
    }
  }

  /** A random point within `spread` pixels of the emitter, written into `p`. */
  private around(p: Phaser.Types.Math.Vector2Like, spread: number): Phaser.Types.Math.Vector2Like {
    p.x = (Math.random() - 0.5) * spread
    p.y = (Math.random() - 0.5) * spread * 0.5
    return p
  }

  /** Each frame: fire glows flicker (unless motion is reduced); forgets puffs of units that are gone. */
  frame(timeMs: number, alive: ReadonlySet<number> | null): void {
    if (this.animateGlow) for (const [id, fire] of this.fires) fire.glow.setAlpha(0.42 + 0.12 * Math.sin(timeMs / 90 + id) * Math.sin(timeMs / 230 + id * 0.7))
    if (alive) for (const id of this.lastPuff.keys()) if (!alive.has(id)) this.lastPuff.delete(id)
  }

  /** How many particle emitters exist (the reduced-motion browser check reads it). */
  get emitters(): number {
    let n = [this.dust, this.mud, this.sparks].filter(Boolean).length
    for (const fire of this.fires.values()) n += Number(Boolean(fire.smoke)) + Number(Boolean(fire.embers))
    return n
  }

  /** Removes every emitter and glow. */
  destroy(): void {
    this.burning([])
    this.dust?.destroy()
    this.mud?.destroy()
    this.sparks?.destroy()
  }
}
