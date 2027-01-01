/**
 * The small textures the battlefield effects draw with, painted once on a
 * canvas and kept by Phaser for the rest of the session: a soft round blob
 * (tracks, dust, smoke, glow), a spark, a tileable mist, a light beam and
 * a plain white square (fading the tracks).
 */
import type Phaser from 'phaser'

/** Texture keys. */
export const FX = { soft: 'fx-soft', spark: 'fx-spark', mist: 'fx-mist', beam: 'fx-beam', white: 'fx-white' } as const

/** Adds a canvas texture under `key` unless it exists, painting it with `paint`. */
function addOnce(scene: Phaser.Scene, key: string, width: number, height: number, paint: (g: CanvasRenderingContext2D) => void): void {
  if (scene.textures.exists(key)) return
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  scene.textures.addCanvas(key, canvas)
}

/** A white disc fading out from `inner` to the edge. */
function softDisc(g: CanvasRenderingContext2D, size: number, inner: number): void {
  const grad = g.createRadialGradient(size / 2, size / 2, inner, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
}

/** Makes every effect texture `scene` does not have yet. */
export function makeFxTextures(scene: Phaser.Scene): void {
  addOnce(scene, FX.soft, 64, 64, (g) => softDisc(g, 64, 0))
  addOnce(scene, FX.spark, 8, 8, (g) => softDisc(g, 8, 1))
  addOnce(scene, FX.white, 4, 4, (g) => {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, 4, 4)
  })
  // Mist: many faint blobs, each drawn again one tile away on every side so the edges wrap.
  addOnce(scene, FX.mist, 512, 512, (g) => {
    let s = 7
    const rand = (): number => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 90; i++) {
      const x = rand() * 512, y = rand() * 512, r = 30 + rand() * 110, a = 0.05 + rand() * 0.1
      for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]] as const) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
        grad.addColorStop(0, `rgba(255,255,255,${a})`)
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = grad
        g.fillRect(0, 0, 512, 512)
      }
    }
  })
  // A beam: bright down its middle, fading to the sides and toward its far end.
  addOnce(scene, FX.beam, 256, 1024, (g) => {
    const across = g.createLinearGradient(0, 0, 256, 0)
    across.addColorStop(0, 'rgba(255,255,255,0)')
    across.addColorStop(0.5, 'rgba(255,255,255,1)')
    across.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = across
    g.fillRect(0, 0, 256, 1024)
    g.globalCompositeOperation = 'destination-in'
    const along = g.createLinearGradient(0, 0, 0, 1024)
    along.addColorStop(0, 'rgba(0,0,0,1)')
    along.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = along
    g.fillRect(0, 0, 256, 1024)
  })
}
