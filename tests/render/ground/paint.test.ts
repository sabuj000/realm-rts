// The free-play painter: pixels from the ground model, lit by the shared sun.
import { describe, it, expect } from 'vitest'
import { groundField, SUN } from '../../../src/render/ground/model.ts'
import { paintGround } from '../../../src/render/ground/paint.ts'
import { Tile, type Terrain } from '../../../src/sim/terrain.ts'

function map(width: number, height: number, water: (x: number, y: number) => boolean): Terrain {
  const tiles = new Uint8Array(width * height).fill(Tile.Grass)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (water(x, y)) tiles[y * width + x] = Tile.Water
  return { width, height, tiles }
}

const px = (data: Uint8ClampedArray, width: number, x: number, y: number) => {
  const i = (y * width + x) * 4
  return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!] as const
}

describe('paintGround', () => {
  it('returns width*px × height*px RGBA pixels, all opaque', () => {
    const f = groundField(map(6, 4, () => false), 1)
    const data = paintGround(f, 8)
    expect(data.length).toBe(6 * 8 * 4 * 8 * 4)
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255)
  })

  it('a slope facing the sun is brighter than the same colour facing away', async () => {
    const { shadeOf } = await import('../../../src/render/ground/paint.ts')
    expect(shadeOf(SUN.x, SUN.y, SUN.z)).toBeGreaterThan(shadeOf(-SUN.x, SUN.y, -SUN.z))
  })

  it('water pixels are bluer than any land pixel next to them', () => {
    const t = map(8, 4, (x) => x >= 4)
    const f = groundField(t, 5)
    const data = paintGround(f, 8)
    const width = 8 * 8
    for (let y = 2; y < 30; y += 4) {
      const land = px(data, width, 3 * 8 + 2, y)
      const water = px(data, width, 5 * 8 + 4, y)
      expect(water[2] - water[0]).toBeGreaterThan(land[2] - land[0])
    }
  })

  // About 200 ms on a developer machine and twice that on a busy CI runner; 1000 ms still flags a slowdown well before the 1.5 s start budget.
  it('a 64×64 free-play map paints at PAINT_PX_PER_TILE in under 1000 ms in Node (median of 3)', async () => {
    const { PAINT_PX_PER_TILE } = await import('../../../src/render/ground/source.ts')
    expect(PAINT_PX_PER_TILE).toBe(16)
    const f = groundField(map(64, 64, (x, y) => (x - 30) ** 2 + (y - 40) ** 2 < 30), 9)
    const times = [0, 1, 2].map(() => {
      const started = performance.now()
      paintGround(f, PAINT_PX_PER_TILE)
      return performance.now() - started
    }).sort((a, b) => a - b)
    expect(times[1]).toBeLessThan(1000)
  })

  it('paints a free-play map exactly as before the sampling was sped up', async () => {
    const { createWorld } = await import('../../../src/sim/world.ts')
    const { createHash } = await import('node:crypto')
    const digest = (seed: number): string => {
      const w = createWorld({ seed, mapWidth: 64, mapHeight: 64 })
      return createHash('sha256').update(paintGround(groundField(w.terrain, seed), 32)).digest('hex').slice(0, 16)
    }
    expect(digest(7)).toBe('6f3435b6b485e5ff')
    expect(digest(11)).toBe('5a5521c99d719c2f')
  })

  it('is deterministic for the same field', () => {
    const f = groundField(map(6, 6, (x, y) => x === y), 4)
    expect(paintGround(f, 4)).toEqual(paintGround(f, 4))
  })
})
