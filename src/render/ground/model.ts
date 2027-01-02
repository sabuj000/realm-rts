/**
 * The ground model: turns a map's tiles and seed into height, wetness and
 * colour at any point, so the offline bake (`art/groundBake.ts`) and the
 * free-play painter (`paint.ts`) draw the same land.
 *
 * Land rises gently from the shore into rolling hills; river beds sink below
 * the water line. Grass is lush or dry in patches, with worn earth, a wet
 * band about two tiles wide along the water and a mud bank at its edge.
 * Forest floor is dark. Pure: no DOM, no three.js, no randomness beyond the
 * seed. Positions are in tiles (fractional); colours are linear RGB, 0 to 1,
 * before any lighting.
 */
import { Tile, type Terrain } from '../../sim/terrain.ts'

/**
 * Elevation of the sun above the horizon, shared by the ground and the sprites. 48°:
 * any lower and the sprites' shadows run out of their frames.
 */
const SUN_ELEVATION = (48 * Math.PI) / 180

/**
 * The one sun, as a unit vector towards it in three.js axes (x east, y up,
 * z south): from the west and a little south, as the sprite studio has
 * always lit its models, 48° above the horizon.
 */
export const SUN: { readonly x: number; readonly y: number; readonly z: number } = {
  x: -0.8 * Math.cos(SUN_ELEVATION),
  y: Math.sin(SUN_ELEVATION),
  z: 0.6 * Math.cos(SUN_ELEVATION),
}

/**
 * How much slopes are steepened when lighting the ground. Seen from straight
 * above under a 48° sun, the true gentle hills barely register; both
 * renderers light them three times as steep, so the land reads as rolling.
 */
export const RELIEF = 3

/** What the model knows about a map, one value per tile; `shore` is the distance in tiles to the nearest water. */
export type GroundField = {
  readonly width: number
  readonly height: number
  readonly shore: Float32Array
  readonly water: Float32Array
  readonly forest: Float32Array
  readonly seed: number
}

/**
 * A smooth 2D value noise in 0..1, seeded. `slot` names the caller's layer:
 * each slot remembers the lattice cell it read last and that cell's four
 * corner hashes, so samples taken in order across a map (most stay in the
 * same cell as the one before) skip the hashing. The values are the same
 * whichever slot is used.
 */
type Noise = (x: number, y: number, slot: number) => number

/** Distinct noise layers (call site and octave) that keep their own cached cell. */
const SLOTS = 64

function noiseOf(seed: number): Noise {
  const hash = (x: number, y: number): number => {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519)) | 0
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295
  }
  const ease = (t: number): number => t * t * (3 - 2 * t)
  // Per slot: the cell's x and y, then its corner hashes a, b, c, d. NaN never equals a cell, so the first read hashes.
  const cells = new Float64Array(SLOTS * 6).fill(NaN)
  return (x, y, slot) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const xf = ease(x - xi), yf = ease(y - yi)
    const o = slot * 6
    if (cells[o] !== xi || cells[o + 1] !== yi) {
      cells[o] = xi
      cells[o + 1] = yi
      cells[o + 2] = hash(xi, yi)
      cells[o + 3] = hash(xi + 1, yi)
      cells[o + 4] = hash(xi, yi + 1)
      cells[o + 5] = hash(xi + 1, yi + 1)
    }
    const a = cells[o + 2]!, b = cells[o + 3]!, c = cells[o + 4]!, d = cells[o + 5]!
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf
  }
}

/** Octaves any one `fbm` call may ask for: each call site owns this many slots. */
const MAX_OCTAVES = 5

/** Fractal noise: `octaves` layers, each twice as fine and half as strong. `site` numbers the call site (slots site×5 …). */
function fbm(n: Noise, x: number, y: number, octaves: number, site: number): number {
  let v = 0, amp = 0.5, freq = 1
  for (let i = 0; i < octaves; i++) {
    v += amp * n(x * freq, y * freq, site * MAX_OCTAVES + i)
    amp *= 0.5
    freq *= 2
  }
  return v
}

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t)
const smoothstep = (x: number, edge0: number, edge1: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

/** The three noises of a seed, cached: samples are taken millions of times per map. */
const noises = new Map<number, readonly [Noise, Noise, Noise]>()
function noisesOf(seed: number): readonly [Noise, Noise, Noise] {
  let n = noises.get(seed)
  if (!n) {
    n = [noiseOf(seed), noiseOf(seed + 7), noiseOf(seed + 13)]
    noises.set(seed, n)
  }
  return n
}

/** Builds the per-tile fields of `terrain`; `seed` shapes the hills and patches. */
export function groundField(terrain: Terrain, seed: number): GroundField {
  const { width: w, height: h, tiles } = terrain
  const water = new Float32Array(w * h)
  const forest = new Float32Array(w * h)
  const shore = new Float32Array(w * h).fill(99)
  for (let i = 0; i < w * h; i++) {
    if (tiles[i] === Tile.Water) {
      water[i] = 1
      shore[i] = 0
    }
    if (tiles[i] === Tile.Forest) forest[i] = 1
  }
  // Two-pass chamfer distance: forward then backward, over the eight neighbours.
  const steps = [[-1, 0, 1], [0, -1, 1], [1, 0, 1], [0, 1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, 1, Math.SQRT2]] as const
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < h; j++) {
      for (let k = 0; k < w; k++) {
        const y = pass ? h - 1 - j : j, x = pass ? w - 1 - k : k, i = y * w + x
        for (const [dx, dy, cost] of steps) {
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const d = shore[ny * w + nx]! + cost
          if (d < shore[i]!) shore[i] = d
        }
      }
    }
  }
  return { width: w, height: h, shore, water, forest, seed }
}

/** Water, forest and shore at the last point `fieldsAt` read; reused so sampling allocates nothing. */
const scratch = { water: 0, forest: 0, shore: 0 }

/** Bilinear samples of the three per-tile fields at (x, y) in tiles, clamped at the map's edge, into `scratch`. */
function fieldsAt(f: GroundField, x: number, y: number): typeof scratch {
  const fx = x - 0.5, fy = y - 0.5
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0
  const maxX = f.width - 1, maxY = f.height - 1
  const ax = x0 < 0 ? 0 : x0 > maxX ? maxX : x0
  const bx = x0 + 1 < 0 ? 0 : x0 + 1 > maxX ? maxX : x0 + 1
  const ay = (y0 < 0 ? 0 : y0 > maxY ? maxY : y0) * f.width
  const by = (y0 + 1 < 0 ? 0 : y0 + 1 > maxY ? maxY : y0 + 1) * f.width
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty
  const blend = (v: Float32Array): number => v[ay + ax]! * w00 + v[ay + bx]! * w10 + v[by + ax]! * w01 + v[by + bx]! * w11
  scratch.water = blend(f.water)
  scratch.forest = blend(f.forest)
  scratch.shore = blend(f.shore)
  return scratch
}

/** Height at (x, y): land above 0, the water bed below -0.1. One tile is one unit across. */
export function sampleHeight(f: GroundField, x: number, y: number): number {
  const [n1, n2, n3] = noisesOf(f.seed)
  const { water: w, forest: fo, shore: d } = fieldsAt(f, x, y)
  const inland = smoothstep(d, 0.3, 3)
  let land = 0.02 + inland * (0.15 + fbm(n1, x / 11, y / 11, 5, 0) * 2.2) + fo * 0.2
  land += (fbm(n2, x * 1.5, y * 1.5, 3, 1) - 0.5) * 0.1 * (0.3 + inland)
  land += inland * (fbm(n3, x * 6, y * 6, 3, 2) - 0.5) * 0.05 // tussocks
  // Land never dips below the water line, or the water sheet would flood it.
  return Math.max(0.01, land) - w * 0.75
}

/** How wet the ground is at (x, y): 1 at the water's edge, 0 from about two tiles inland. */
export function sampleWetness(f: GroundField, x: number, y: number): number {
  return smoothstep(2 - fieldsAt(f, x, y).shore, 0, 1.6)
}

/** Linear RGB of an sRGB hex colour. */
function linear(hex: number): readonly [number, number, number] {
  const c = (v: number): number => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return [c((hex >> 16) & 255), c((hex >> 8) & 255), c(hex & 255)]
}

const LUSH = linear(0x557a2c)
const DRY = linear(0xa19a4e)
const EARTH = linear(0x6e5538)
const FOREST_FLOOR = linear(0x2f4223)
const MUD = linear(0x3b3326)
const WET_GRASS = linear(0x34552a)

/** Ground colour at (x, y), linear RGB, before light and shade. */
export function sampleColor(f: GroundField, x: number, y: number): readonly [number, number, number] {
  const out = colorInto(f, x, y, colorScratch)
  return [out[0], out[1], out[2]]
}

/** Where `colorInto` writes when `sampleColor` calls it. */
const colorScratch: [number, number, number] = [0, 0, 0]

/** Moves `out` a share `t` of the way towards colour `c`. */
function mixInto(out: [number, number, number], c: readonly [number, number, number], t: number): void {
  out[0] += (c[0] - out[0]) * t
  out[1] += (c[1] - out[1]) * t
  out[2] += (c[2] - out[2]) * t
}

/**
 * `sampleColor` without allocating: writes the colour at (x, y) into `out`
 * and returns it. The painter calls it a million times per map.
 */
export function colorInto(f: GroundField, x: number, y: number, out: [number, number, number]): [number, number, number] {
  const [n1, n2, n3] = noisesOf(f.seed)
  const { water: w, forest: fo, shore: d } = fieldsAt(f, x, y)
  out[0] = LUSH[0]
  out[1] = LUSH[1]
  out[2] = LUSH[2]
  mixInto(out, DRY, smoothstep(fbm(n3, x / 10, y / 10, 4, 3), 0.4, 0.75) * smoothstep(d, 1.5, 4) * 0.6)
  mixInto(out, EARTH, smoothstep(fbm(n2, x / 3, y / 3, 4, 4), 0.62, 0.75) * 0.45)
  mixInto(out, WET_GRASS, smoothstep(2.2 - d, 0, 1.5) * 0.8)
  mixInto(out, EARTH, smoothstep(1.1 - d, 0, 0.6) * 0.7) // the bank at the water's edge
  mixInto(out, FOREST_FLOOR, fo * 0.85)
  mixInto(out, MUD, Math.max(w, smoothstep(1 - d, 0, 1)))
  // Blade-level speckle, as a brightness change so it never shifts the hue.
  const speck = 1 + (fbm(n1, x * 14, y * 14, 2, 5) - 0.5) * 0.5 + (fbm(n3, x * 40, y * 40, 1, 6) - 0.5) * 0.25
  out[0] *= speck
  out[1] *= speck
  out[2] *= speck
  return out
}
