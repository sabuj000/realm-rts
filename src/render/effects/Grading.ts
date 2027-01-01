/**
 * Colour grading on the main camera: a touch more contrast and colour,
 * warmer highlights, a faint bloom on bright spots and a soft vignette, so
 * the whole battlefield reads as one picture. WebGL only; the minimap
 * camera is left plain.
 */
import type Phaser from 'phaser'

/** Warm highlights: red up a little, blue down (a 4×5 colour matrix). */
const WARM = [1.06, 0, 0, 0, 0.01, 0, 1.02, 0, 0, 0, 0, 0, 0.92, 0, 0, 0, 0, 0, 1, 0]

/** The grading, bloom and vignette on one camera. */
export class Grading {
  private readonly camera: Phaser.Cameras.Scene2D.Camera
  private grade: Phaser.FX.ColorMatrix | null = null
  private vignette: Phaser.FX.Vignette | null = null
  private bloom: Phaser.FX.Bloom | null = null

  /** Grades `camera`; nothing shows until `set` turns parts on. */
  constructor(camera: Phaser.Cameras.Scene2D.Camera) {
    this.camera = camera
  }

  /** Turns the grading (with its vignette) and the bloom on or off. */
  set(on: { readonly grading: boolean; readonly bloom: boolean }): void {
    const fx = this.camera.postFX
    if (!fx) return // Canvas renderer: no post effects
    if (on.grading && !this.grade) {
      this.grade = fx.addColorMatrix()
      this.grade.contrast(0.1, true)
      this.grade.saturate(0.15, true)
      this.grade.multiply(WARM, true)
      this.vignette = fx.addVignette(0.5, 0.5, 0.92, 0.32)
    } else if (!on.grading && this.grade) {
      // At runtime the colour matrix is an effect controller like the others; Phaser's types only say it is a matrix.
      fx.remove(this.grade as unknown as Phaser.FX.Controller)
      if (this.vignette) fx.remove(this.vignette)
      this.grade = this.vignette = null
    }
    if (on.bloom && !this.bloom) this.bloom = fx.addBloom(0xffffff, 1, 1, 0.35, 1.02, 4)
    else if (!on.bloom && this.bloom) {
      fx.remove(this.bloom)
      this.bloom = null
    }
  }

  /** Takes every effect off the camera. */
  destroy(): void {
    this.set({ grading: false, bloom: false })
  }
}
