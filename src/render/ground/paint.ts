/**
 * The free-play painter: turns the ground model into RGBA pixels in the
 * player's browser, for random maps that have no baked ground image.
 *
 * Lighting is simpler than the offline bake but uses the same sun: each point
 * is shaded by how squarely it faces `SUN`, hollows are darkened, and water
 * gets a flat sky-tinted colour, deeper where it is deep, with soft ripple
 * highlights. The model is sampled on a 2 px grid and each sample fills a
 * 2×2 block, a quarter of the work, which keeps a 64×64 map within budget.
 */
import { sampleColor, sampleHeight, SUN, type GroundField } from './model.ts'

/** Base colour of painted water, linear RGB (sRGB #1d3f4f). */
export const WATER_RGB: readonly [number, number, number] = [0.0123, 0.0497, 0.0782]

/** Light on a surface whose normal is (nx, ny, nz), unnormalised: a sky floor plus the sun's share. */
export function shadeOf(nx: number, ny: number, nz: number): number {
  const len = Math.hypot(nx, ny, nz) || 1
  const facing = (nx * SUN.x + ny * SUN.y + nz * SUN.z) / len
  return 0.55 + 0.6 * Math.max(0, facing)
}

/** Linear 0..1 to sRGB 0..255, through a table: the painter converts millions of values. */
const TABLE_SIZE = 4096
const TO_SRGB = new Uint8Array(TABLE_SIZE + 1)
for (let i = 0; i <= TABLE_SIZE; i++) {
  const v = i / TABLE_SIZE
  TO_SRGB[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
}
const srgb = (v: number): number => TO_SRGB[Math.round(Math.min(1, Math.max(0, v)) * TABLE_SIZE)]!

/** How much slopes are steepened when shading, so gentle hills read from straight above. */
const RELIEF = 3

/** Sample step in pixels. */
const STEP = 2

/**
 * Paints `f` at `pxPerTile` pixels per tile: RGBA, (width × px) by
 * (height × px), sRGB, every pixel opaque. North is at the top.
 */
export function paintGround(f: GroundField, pxPerTile: number): Uint8ClampedArray<ArrayBuffer> {
  const width = f.width * pxPerTile
  const height = f.height * pxPerTile
  const out = new Uint8ClampedArray(new ArrayBuffer(width * height * 4))
  // Heights on the sample grid, with one extra row and column so every sample has a neighbour.
  const gw = Math.ceil(width / STEP) + 1
  const gh = Math.ceil(height / STEP) + 1
  const tilesPerSample = STEP / pxPerTile
  const heights = new Float32Array(gw * gh)
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) heights[gy * gw + gx] = sampleHeight(f, (gx + 0.5) * tilesPerSample, (gy + 0.5) * tilesPerSample)
  }
  const at = (gx: number, gy: number): number => heights[Math.min(gh - 1, Math.max(0, gy)) * gw + Math.min(gw - 1, Math.max(0, gx))]!
  // How far away, in samples, the cavity test looks: about a quarter of a tile.
  const reach = Math.max(1, Math.round(0.25 / tilesPerSample))
  for (let gy = 0; gy < gh - 1; gy++) {
    for (let gx = 0; gx < gw - 1; gx++) {
      const tx = (gx + 0.5) * tilesPerSample, ty = (gy + 0.5) * tilesPerSample
      const h = at(gx, gy)
      let r: number, g: number, b: number
      if (h < -0.1) {
        // Water: darker with depth, with soft highlights where ripples face the sky.
        const depth = Math.min(1, (-0.1 - h) / 0.6)
        // Broad, faint ripples, and the sky's sheen brighter towards the sun's side of the map.
        const ripple = Math.sin(tx * 2.1 + Math.sin(ty * 1.3) * 1.5) * Math.sin(ty * 2.7 - tx * 0.8)
        const sheen = 0.012 + 0.01 * ripple + 0.008 * Math.max(0, 1 - (tx + ty) / (f.width + f.height))
        const dim = 1 - depth * 0.35
        r = WATER_RGB[0] * dim + sheen * 0.6
        g = WATER_RGB[1] * dim + sheen * 0.9
        b = WATER_RGB[2] * dim + sheen * 1.2
      } else {
        const c = sampleColor(f, tx, ty)
        // Normal from height differences across one sample; heights are in tile units like x and y.
        const dx = (at(gx + 1, gy) - at(gx - 1, gy)) / (2 * tilesPerSample)
        const dz = (at(gx, gy + 1) - at(gx, gy - 1)) / (2 * tilesPerSample)
        // Slopes exaggerated threefold for shading only: seen from straight above, true slopes barely register.
        const light = shadeOf(-dx * RELIEF, 1, -dz * RELIEF)
        const around = (at(gx - reach, gy) + at(gx + reach, gy) + at(gx, gy - reach) + at(gx, gy + reach)) / 4
        const cavity = Math.min(0.45, Math.max(0, (around - h) * 3.5))
        const k = light * (1 - cavity)
        r = c[0] * k
        g = c[1] * k
        b = c[2] * k
      }
      const R = srgb(r), G = srgb(g), B = srgb(b)
      for (let py = gy * STEP; py < Math.min(height, gy * STEP + STEP); py++) {
        let i = (py * width + gx * STEP) * 4
        for (let px = gx * STEP; px < Math.min(width, gx * STEP + STEP); px++) {
          out[i] = R
          out[i + 1] = G
          out[i + 2] = B
          out[i + 3] = 255
          i += 4
        }
      }
    }
  }
  return out
}
