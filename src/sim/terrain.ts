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
export const Tile = { Grass: 0, Forest: 1, Water: 2, Berries: 3, Stone: 4, Gold: 5, Building: 6 } as const

/** One of the `Tile` values. */
export type TileType = (typeof Tile)[keyof typeof Tile]

/** Integer tile coordinates. */
export type TilePoint = { readonly x: number; readonly y: number }

/**
 * The ground of a whole map. `tiles` is row-major (`y * width + x`). It is
 * never changed in place: when a building goes up or a resource runs out,
 * the simulation makes a changed copy.
 */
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

/** Maps narrower or shorter than this have no enemy corner: the two starts would overlap. */
const MIN_ENEMY_MAP_SIZE = 40

/** The enemy's start, in the corner opposite the player's, or `null` on maps too small for one. */
export function ENEMY_START(width: number, height: number): TilePoint | null {
  if (width < MIN_ENEMY_MAP_SIZE || height < MIN_ENEMY_MAP_SIZE) return null
  return { x: width - 1 - PLAYER_START.x, y: height - 1 - PLAYER_START.y }
}

/**
 * Generates the terrain for a `width` × `height` map, keeping `start` and
 * every point in `others` clear, stocked with start resources, and reachable
 * from `start`. Points in `keep` (a level's camps, flags and the like) are
 * cleared and joined to `start` the same way, but get no start resources.
 */
export function generateTerrain(width: number, height: number, rng: Rng, start: TilePoint, others: readonly TilePoint[] = [], keep: readonly TilePoint[] = []): Terrain {
  const tiles = new Uint8Array(width * height) // starts as all grass (0)
  const terrain: Terrain = { width, height, tiles }
  const starts = [start, ...others]
  const clear = [...starts, ...keep]
  const forests = Math.round((width * height) / TILES_PER_FOREST)
  const lakes = Math.round(forests / 2)

  for (let i = 0; i < forests + lakes; i++) {
    const type = i < forests ? Tile.Forest : Tile.Water
    paintDisc(terrain, rng.int(0, width - 1), rng.int(0, height - 1), rng.int(MIN_PATCH_RADIUS, MAX_PATCH_RADIUS), type, clear)
  }
  // A road between the starts, carved before resources are placed and kept free of them,
  // so no lake, forest or deposit can cut one start off from the other.
  const road = new Set<number>()
  for (const other of [...others, ...keep]) carvePath(terrain, other, start, new Set(), road)
  for (const s of starts) placeStartResources(terrain, rng, s, road)
  scatterResources(terrain, rng, clear, road)
  fillUnreachable(terrain, start)
  return terrain
}

/** Fills a disc of tiles with `type`, except near any of `starts`. */
function paintDisc(terrain: Terrain, cx: number, cy: number, radius: number, type: TileType, starts: readonly TilePoint[]): void {
  for (let y = Math.max(0, cy - radius); y <= Math.min(terrain.height - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(terrain.width - 1, cx + radius); x++) {
      if (Math.hypot(x - cx, y - cy) > radius) continue
      if (starts.some((s) => Math.hypot(x - s.x, y - s.y) <= START_CLEAR_RADIUS)) continue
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
  // A resource nobody can stand next to could never be gathered; make it forest.
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== Tile.Berries && tiles[i] !== Tile.Stone && tiles[i] !== Tile.Gold) continue
    const x = i % width
    const y = (i - x) / width
    const touchesReached = NEIGHBOURS.some(([dx, dy]) => isWalkable(terrain, x + dx, y + dy) && reached[(y + dy) * width + x + dx] === 1)
    if (!touchesReached) tiles[i] = Tile.Forest
  }
}

/** A resource patch: which tile type, and its tiles relative to its top-left corner. */
type Feature = { type: TileType; offsets: readonly (readonly [number, number])[] }

/** A 2×2 deposit. */
const DEPOSIT = [[0, 0], [1, 0], [0, 1], [1, 1]] as const
/** A 3×2 clump of six berry bushes. */
const BERRY_CLUMP = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] as const

/** Start-area resources must be this far from the start, in tiles. */
const START_RESOURCE_MIN = 7
const START_RESOURCE_MAX = 11
/** Map area per scattered patch of each kind. */
const TILES_PER_SCATTERED = 800
/** Random positions tried before a patch is skipped (only on very small maps). */
const PLACEMENT_TRIES = 200

/**
 * Places one berry clump, one stone deposit and one gold deposit 7–11 tiles
 * from the start, so every game opens with the same choices. Obstacles
 * touching them are cleared so workers can reach them.
 */
function placeStartResources(terrain: Terrain, rng: Rng, start: TilePoint, road: ReadonlySet<number>): void {
  const features: Feature[] = [
    { type: Tile.Berries, offsets: BERRY_CLUMP },
    { type: Tile.Stone, offsets: DEPOSIT },
    { type: Tile.Gold, offsets: DEPOSIT },
  ]
  const used = new Set<number>()
  for (const feature of features) {
    for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt++) {
      // Random offsets rather than an angle: trigonometry can round differently between browsers.
      const ax = start.x + rng.int(-START_RESOURCE_MAX, START_RESOURCE_MAX)
      const ay = start.y + rng.int(-START_RESOURCE_MAX, START_RESOURCE_MAX)
      const cells = feature.offsets.map(([dx, dy]) => ({ x: ax + dx, y: ay + dy }))
      const fits = cells.every((c) => {
        const d = Math.hypot(c.x - start.x, c.y - start.y)
        const i = c.y * terrain.width + c.x
        return awayFromEdge(terrain, c.x, c.y) && d >= START_RESOURCE_MIN && d <= START_RESOURCE_MAX && !used.has(i) && !road.has(i)
      })
      if (!fits) continue
      for (const c of cells) {
        used.add(c.y * terrain.width + c.x)
        terrain.tiles[c.y * terrain.width + c.x] = feature.type
      }
      for (const c of cells) clearAround(terrain, c, used)
      carvePath(terrain, cells[0]!, start, used)
      break
    }
  }
}

/** Scatters more deposits and berry clumps over open grass, away from every start and off the road. */
function scatterResources(terrain: Terrain, rng: Rng, starts: readonly TilePoint[], road: ReadonlySet<number>): void {
  const count = Math.round((terrain.width * terrain.height) / TILES_PER_SCATTERED)
  const features: Feature[] = [
    { type: Tile.Stone, offsets: DEPOSIT },
    { type: Tile.Gold, offsets: DEPOSIT },
    { type: Tile.Berries, offsets: BERRY_CLUMP },
  ]
  for (const feature of features) {
    for (let n = 0; n < count; n++) {
      for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt++) {
        const ax = rng.int(0, terrain.width - 1)
        const ay = rng.int(0, terrain.height - 1)
        const cells = feature.offsets.map(([dx, dy]) => ({ x: ax + dx, y: ay + dy }))
        const fits = cells.every((c) =>
          awayFromEdge(terrain, c.x, c.y) && isWalkable(terrain, c.x, c.y) && !road.has(c.y * terrain.width + c.x) &&
          starts.every((s) => Math.hypot(c.x - s.x, c.y - s.y) > START_RESOURCE_MAX))
        if (!fits) continue
        for (const c of cells) terrain.tiles[c.y * terrain.width + c.x] = feature.type
        break
      }
    }
  }
}

/** Turns forest and water touching `c` into grass, leaving tiles in `keep` alone. */
function clearAround(terrain: Terrain, c: TilePoint, keep: ReadonlySet<number>): void {
  for (const [dx, dy] of NEIGHBOURS) {
    const x = c.x + dx
    const y = c.y + dy
    if (!inMap(terrain, x, y)) continue
    const i = y * terrain.width + x
    if (keep.has(i)) continue
    if (terrain.tiles[i] === Tile.Forest || terrain.tiles[i] === Tile.Water) terrain.tiles[i] = Tile.Grass
  }
}

/** True if (x, y) is on the map. */
function inMap(terrain: Terrain, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < terrain.width && y < terrain.height
}

/**
 * True if (x, y) is on the map and not on its outer edge. A patch tile on the
 * edge can be surrounded by its own patch and the edge, leaving nowhere to stand.
 */
function awayFromEdge(terrain: Terrain, x: number, y: number): boolean {
  return x >= 1 && y >= 1 && x <= terrain.width - 2 && y <= terrain.height - 2
}

/**
 * Clears forest and water along an L-shaped line (across, then down or up)
 * from next to `from` to `to`, so a start resource is never sealed inside a
 * forest or behind a lake. Straight steps only, so the path never relies on
 * squeezing diagonally between obstacles. Every tile on the line is added to
 * `record`, if given.
 */
function carvePath(terrain: Terrain, from: TilePoint, to: TilePoint, keep: ReadonlySet<number>, record?: Set<number>): void {
  let x = from.x
  let y = from.y
  const clear = () => {
    const i = y * terrain.width + x
    record?.add(i)
    if (!keep.has(i) && (terrain.tiles[i] === Tile.Forest || terrain.tiles[i] === Tile.Water)) terrain.tiles[i] = Tile.Grass
  }
  while (x !== to.x) {
    x += Math.sign(to.x - x)
    clear()
  }
  while (y !== to.y) {
    y += Math.sign(to.y - y)
    clear()
  }
}
