/**
 * Atmosphere: a thin mist drifting over the land (under the units, so they
 * stay crisp), soft beams of sunlight breathing in the haze, and small
 * sparkles of sun on water in view. Each part can be switched off on its
 * own, for reduced motion and the frame-rate guard.
 */
import type Phaser from 'phaser'
import type { GroundField } from '../ground/model.ts'
import { FX } from './textures.ts'

/** Sun sparkles shown at once, and how long each lasts. */
const GLINTS = 14
const GLINT_MS = 1600
/** The beams: across the screen (share of its width), width scale and brightness. */
const BEAMS = [[0.18, 1.2], [0.42, 0.8], [0.7, 1.5]] as const

/** One sparkle: where it is and when it started. */
type Glint = { readonly image: Phaser.GameObjects.Image; born: number }

/** The mist, beams and glints. */
export class Atmosphere {
  private readonly scene: Phaser.Scene
  private readonly hide: (o: Phaser.GameObjects.GameObject) => void
  private readonly field: GroundField
  private readonly hasWater: boolean
  private mist: Phaser.GameObjects.TileSprite | null = null
  private beams: Phaser.GameObjects.Image[] = []
  private glints: Glint[] = []

  /** Prepares the atmosphere for a map; nothing shows until `set` turns parts on. */
  constructor(scene: Phaser.Scene, field: GroundField, hide: (o: Phaser.GameObjects.GameObject) => void) {
    this.scene = scene
    this.hide = hide
    this.field = field
    this.hasWater = field.water.some((w) => w > 0.5)
  }

  /** Turns the mist, beams and glints on or off. */
  set(on: { readonly mist: boolean; readonly beams: boolean; readonly glints: boolean }): void {
    const cam = this.scene.cameras.main
    if (on.mist && !this.mist) {
      this.mist = this.scene.add.tileSprite(0, 0, cam.width, cam.height, FX.mist).setOrigin(0).setScrollFactor(0).setDepth(0.9).setAlpha(0.14).setTint(0xeef0f2)
      this.hide(this.mist)
    } else if (!on.mist && this.mist) {
      this.mist.destroy()
      this.mist = null
    }
    if (on.beams && this.beams.length === 0) {
      this.beams = BEAMS.map(([, width]) => {
        const beam = this.scene.add.image(0, -80, FX.beam).setOrigin(0.5, 0).setRotation(-0.55).setScale(width, 1.2)
          .setTint(0xffe6b0).setBlendMode('ADD').setScrollFactor(0).setDepth(2.36)
        this.hide(beam)
        return beam
      })
    } else if (!on.beams) {
      for (const b of this.beams) b.destroy()
      this.beams = []
    }
    if (on.glints && this.glints.length === 0 && this.hasWater) {
      for (let i = 0; i < GLINTS; i++) {
        const image = this.scene.add.image(-100, -100, FX.spark).setBlendMode('ADD').setTint(0xfff6dc).setDepth(0.3).setAlpha(0)
        this.hide(image)
        this.glints.push({ image, born: -GLINT_MS * (i / GLINTS) }) // staggered, so they never all blink together
      }
    } else if (!on.glints) {
      for (const g of this.glints) g.image.destroy()
      this.glints = []
    }
  }

  /** Each frame: the mist drifts with the view, beams breathe, glints fade in and out on water in view. */
  frame(timeMs: number): void {
    const cam = this.scene.cameras.main
    if (this.mist) {
      if (this.mist.width !== cam.width || this.mist.height !== cam.height) this.mist.setSize(cam.width, cam.height)
      this.mist.tilePositionX = cam.scrollX + timeMs * 0.006
      this.mist.tilePositionY = cam.scrollY + timeMs * 0.0025
    }
    this.beams.forEach((b, i) => b.setPosition(cam.width * BEAMS[i]![0], -80).setAlpha(0.08 + 0.05 * (1 + Math.sin(timeMs / 2400 + i * 1.7))))
    for (const g of this.glints) {
      const age = timeMs - g.born
      if (age >= GLINT_MS || age < 0) {
        g.born = timeMs
        this.placeGlint(g.image, cam)
      }
      g.image.setAlpha(Math.sin((Math.PI * Math.max(0, timeMs - g.born)) / GLINT_MS) * 0.9)
    }
  }

  /** Moves a glint to a random spot on a water tile in view, or out of sight when none is. */
  private placeGlint(image: Phaser.GameObjects.Image, cam: Phaser.Cameras.Scene2D.Camera): void {
    const { width, height, water } = this.field
    const view = cam.worldView
    const x0 = Math.max(0, Math.floor(view.x / 32)), x1 = Math.min(width - 1, Math.floor(view.right / 32))
    const y0 = Math.max(0, Math.floor(view.y / 32)), y1 = Math.min(height - 1, Math.floor(view.bottom / 32))
    let chosen = -1, seen = 0
    // One pass over the tiles in view, keeping each water tile with an equal chance (reservoir sampling).
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (water[y * width + x]! > 0.5 && Math.random() * ++seen < 1) chosen = y * width + x
    if (chosen < 0) image.setPosition(-100, -100)
    else image.setPosition((chosen % width + Math.random()) * 32, (Math.floor(chosen / width) + Math.random()) * 32).setScale(0.6 + Math.random() * 0.8)
  }

  /** Removes everything. */
  destroy(): void {
    this.set({ mist: false, beams: false, glints: false })
  }
}
