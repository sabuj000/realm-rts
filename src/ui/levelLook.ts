/**
 * How each level looks in the menus: a banner colour of its own, and a
 * small painted strip of its real map, drawn from the same ground a game
 * of that level starts on (`levelTerrain`), so the strip never lies about
 * the map. Used by the campaign list and the briefing.
 */
import type { Level } from '../sim/level.ts'
import { levelTerrain } from '../sim/level.ts'
import { Tile, type TileType } from '../sim/terrain.ts'

/** One banner colour per level, in order: ten hues far enough apart to tell at a glance. */
export const LEVEL_BANNERS: readonly string[] = [
  '#4f9d4a', // 1 harvest green
  '#c8802a', // 2 amber
  '#3c6fd1', // 3 Larkvale blue
  '#8a3b2e', // 4 ember red
  '#8e8f96', // 5 stone grey
  '#b59a5b', // 6 road tan
  '#c9a227', // 7 gold
  '#2f8f93', // 8 river teal
  '#6b4aa0', // 9 dusk violet
  '#b3343f', // 10 crimson
]

/** The strip's colour for each kind of tile, as RGB. */
export const STRIP_COLORS: Readonly<Record<TileType, readonly [number, number, number]>> = {
  [Tile.Grass]: [104, 142, 70],
  [Tile.Forest]: [44, 82, 46],
  [Tile.Water]: [62, 112, 168],
  [Tile.Berries]: [150, 62, 88],
  [Tile.Stone]: [150, 150, 146],
  [Tile.Gold]: [222, 184, 64],
  [Tile.Building]: [120, 96, 70],
}

/** The banner colour of `level`. */
export function bannerOf(level: Level): string {
  return LEVEL_BANNERS[(level.number - 1) % LEVEL_BANNERS.length]!
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * The map of `level` squeezed to `width` × `height` RGBA pixels, each pixel
 * the tile nearest its centre, with every side's start marked by a 2×2 dot
 * in the level's banner colour.
 */
export function mapStripPixels(level: Level, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  const terrain = levelTerrain(level)
  const out = new Uint8ClampedArray(new ArrayBuffer(width * height * 4))
  for (let y = 0; y < height; y++) {
    const ty = Math.min(terrain.height - 1, Math.floor(((y + 0.5) * terrain.height) / height))
    for (let x = 0; x < width; x++) {
      const tx = Math.min(terrain.width - 1, Math.floor(((x + 0.5) * terrain.width) / width))
      const [r, g, b] = STRIP_COLORS[terrain.tiles[ty * terrain.width + tx] as TileType]
      out.set([r, g, b, 255], (y * width + x) * 4)
    }
  }
  const banner = rgb(bannerOf(level))
  for (const player of level.players) {
    const cx = Math.floor((player.start[0] * width) / terrain.width)
    const cy = Math.floor((player.start[1] * height) / terrain.height)
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const x = Math.min(width - 1, cx + dx)
        const y = Math.min(height - 1, cy + dy)
        out.set([...banner, 255], (y * width + x) * 4)
      }
    }
  }
  return out
}

/** Paints `level`'s map strip onto `canvas`, at 160 × 48 pixels. */
export function drawMapStrip(canvas: HTMLCanvasElement, level: Level): void {
  canvas.width = 160
  canvas.height = 48
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.putImageData(new ImageData(mapStripPixels(level, 160, 48), 160, 48), 0, 0)
}
