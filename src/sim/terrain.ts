/**
 * Terrain: the tile map's ground types, and how a map is generated from a seed.
 *
 * The map is a grid of tiles. Grass can be walked on; forest and water block
 * movement. Generation scatters round forests and lakes, keeps the player's
 * start clear, and then fills in any grass the start can't reach, so every
 * move order has somewhere real to go.
 */
import type { Rng } from './rng.ts'

/** Ground types. A const object instead of an `enum`, which Node's type stripping doesn't support. */
export const Tile = { Grass: 0, Forest: 1, Water: 2 } as const

/** One of the `Tile` values. */
export type TileType = (typeof Tile)[keyof typeof Tile]

/** Integer tile coordinates. */
export type TilePoint = { readonly x: number; readonly y: number }

/** The ground of a whole map. `tiles` is row-major (`y * width + x`) and never changed after creation. */
export type Terrain = { readonly width: number; readonly height: number; readonly tiles: Uint8Array }

/** Where the player's town starts in milestone 2. */
export const PLAYER_START: TilePoint = { x: 8, y: 8 }

/** Tiles within this distance of the start are always grass, leaving room for the first units. */
export const START_CLEAR_RADIUS = 5

/** Smallest and largest radius of a generated forest or lake, in tiles. */
const MIN_PATCH_RADIUS = 2
const MAX_PATCH_RADIUS = 5

/** Map area per forest patch; lakes are half as many. */
const TILES_PER_FOREST = 400

/** The eight neighbours of a tile, as [dx, dy]. */
export const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** True if (x, y) is on the map and the ground there can be walked on. */
export function isWalkable(terrain: Terrain, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= terrain.width || y >= terrain.height) return false
  return terrain.tiles[y * terrain.width + x] === Tile.Grass
}

/**
 * True if a unit may step from (x, y) by (dx, dy). A diagonal step also needs
 * both side tiles open, so units never squeeze between two touching obstacles.
 */
export function canStep(terrain: Terrain, x: number, y: number, dx: number, dy: number): boolean {
  if (!isWalkable(terrain, x + dx, y + dy)) return false
  if (dx === 0 || dy === 0) return true
  return isWalkable(terrain, x + dx, y) && isWalkable(terrain, x, y + dy)
}

/** Generates the terrain for a `width` × `height` map, keeping `start` clear and reachable. */
export function generateTerrain(width: number, height: number, rng: Rng, start: TilePoint): Terrain {
  const tiles = new Uint8Array(width * height) // starts as all grass (0)
  const terrain: Terrain = { width, height, tiles }
  const forests = Math.round((width * height) / TILES_PER_FOREST)
  const lakes = Math.round(forests / 2)

  for (let i = 0; i < forests + lakes; i++) {
    const type = i < forests ? Tile.Forest : Tile.Water
    paintDisc(terrain, rng.int(0, width - 1), rng.int(0, height - 1), rng.int(MIN_PATCH_RADIUS, MAX_PATCH_RADIUS), type, start)
  }
  fillUnreachable(terrain, start)
  return terrain
}

/** Fills a disc of tiles with `type`, except near `start`. */
function paintDisc(terrain: Terrain, cx: number, cy: number, radius: number, type: TileType, start: TilePoint): void {
  for (let y = Math.max(0, cy - radius); y <= Math.min(terrain.height - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(terrain.width - 1, cx + radius); x++) {
      if (Math.hypot(x - cx, y - cy) > radius) continue
      if (Math.hypot(x - start.x, y - start.y) <= START_CLEAR_RADIUS) continue
      terrain.tiles[y * terrain.width + x] = type
    }
  }
}

/** Turns every grass tile that units starting at `start` could never reach into forest. */
function fillUnreachable(terrain: Terrain, start: TilePoint): void {
  const { width, tiles } = terrain
  const reached = new Uint8Array(tiles.length)
  reached[start.y * width + start.x] = 1
  const queue: TilePoint[] = [start]
  // An index into the queue instead of shift(), which is slow on large arrays.
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!
    for (const [dx, dy] of NEIGHBOURS) {
      if (!canStep(terrain, p.x, p.y, dx, dy)) continue
      const i = (p.y + dy) * width + (p.x + dx)
      if (reached[i]) continue
      reached[i] = 1
      queue.push({ x: p.x + dx, y: p.y + dy })
    }
  }
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === Tile.Grass && !reached[i]) tiles[i] = Tile.Forest
  }
}
