// The ground model: heights, wetness and colours both ground renderers read.
import { describe, it, expect } from 'vitest'
import { groundField, sampleColor, sampleHeight, sampleWetness, SUN } from '../../../src/render/ground/model.ts'
import { levelByNumber } from '../../../src/levels/index.ts'
import { levelTerrain } from '../../../src/sim/level.ts'
import { Tile, type Terrain } from '../../../src/sim/terrain.ts'

const level = levelByNumber(1)!
const terrain = levelTerrain(level)

/** A 12×8 map: grass, a water column at x = 2, a forest block at x 8–10. */
function tiny(): Terrain {
  const tiles = new Uint8Array(12 * 8).fill(Tile.Grass)
  for (let y = 0; y < 8; y++) {
    tiles[y * 12 + 2] = Tile.Water
    for (let x = 8; x < 11; x++) tiles[y * 12 + x] = Tile.Forest
  }
  return { width: 12, height: 8, tiles }
}

const centres = (t: Terrain) => {
  const out: { x: number; y: number; tile: number }[] = []
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) out.push({ x: x + 0.5, y: y + 0.5, tile: t.tiles[y * t.width + x]! })
  return out
}

describe('ground model', () => {
  it('is deterministic: the same terrain and seed give the same samples', () => {
    const a = groundField(terrain, level.seed)
    const b = groundField(terrain, level.seed)
    for (const [x, y] of [[3.2, 7.9], [20, 20], [39.5, 0.1]] as const) {
      expect(sampleHeight(a, x, y)).toBe(sampleHeight(b, x, y))
      expect(sampleColor(a, x, y)).toEqual(sampleColor(b, x, y))
      expect(sampleWetness(a, x, y)).toBe(sampleWetness(b, x, y))
    }
  })

  it('water lies below the water line (height < -0.1) and all land above 0', () => {
    const f = groundField(terrain, level.seed)
    for (const c of centres(terrain)) {
      const h = sampleHeight(f, c.x, c.y)
      if (c.tile === Tile.Water) expect(h).toBeLessThan(-0.1)
      else expect(h).toBeGreaterThan(0)
    }
  })

  it('land right at the shore (0.3 tiles) is wetter than 0.5; land 5 tiles inland is below 0.1', () => {
    const f = groundField(tiny(), 1)
    expect(sampleWetness(f, 3.3, 4)).toBeGreaterThan(0.5)
    expect(sampleWetness(f, 8, 4)).toBeLessThan(0.1)
  })

  it('a different seed changes the hills but never raises water or sinks land', () => {
    const a = groundField(terrain, 1)
    const b = groundField(terrain, 2)
    let differs = false
    for (const c of centres(terrain)) {
      const ha = sampleHeight(a, c.x, c.y), hb = sampleHeight(b, c.x, c.y)
      if (ha !== hb) differs = true
      if (c.tile === Tile.Water) expect(hb).toBeLessThan(-0.1)
      else expect(hb).toBeGreaterThan(0)
    }
    expect(differs).toBe(true)
  })

  it('forest tiles are darker than open grass on average', () => {
    const t = tiny()
    const f = groundField(t, 3)
    const lum = (c: readonly [number, number, number]) => c[0] + c[1] + c[2]
    let forest = 0, grass = 0, nf = 0, ng = 0
    for (const c of centres(t)) {
      if (c.tile === Tile.Forest) { forest += lum(sampleColor(f, c.x, c.y)); nf++ }
      else if (c.tile === Tile.Grass && c.x > 5 && c.x < 7) { grass += lum(sampleColor(f, c.x, c.y)); ng++ }
    }
    expect(forest / nf).toBeLessThan(grass / ng)
  })

  it('SUN is a unit vector with elevation 48° ± 0.5°', () => {
    expect(Math.hypot(SUN.x, SUN.y, SUN.z)).toBeCloseTo(1, 6)
    expect((Math.asin(SUN.y) * 180) / Math.PI).toBeCloseTo(48, 0)
  })

  it('samples off the map edge clamp instead of returning NaN', () => {
    const f = groundField(tiny(), 1)
    for (const [x, y] of [[-3, -3], [50, 2], [4, 90]] as const) {
      expect(Number.isFinite(sampleHeight(f, x, y))).toBe(true)
      expect(Number.isFinite(sampleWetness(f, x, y))).toBe(true)
      for (const v of sampleColor(f, x, y)) expect(Number.isFinite(v)).toBe(true)
    }
  })
})
