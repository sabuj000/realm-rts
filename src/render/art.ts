/**
 * The detailed look, as plain shapes: trees, rocks and bushes on the ground,
 * and a silhouette for each kind of building. All of it is our own simple
 * style, drawn in code, so the game ships no image files.
 *
 * Shapes are measured in tiles from the tile's (or the building's) top-left
 * corner, so this module needs no Phaser and is tested on its own. Variety
 * comes from a hash of the tile's position, never from Math.random, so a map
 * always looks the same.
 */
import { Tile } from '../sim/terrain.ts'
import type { BuildingKind } from '../sim/buildings.ts'

/** A colour as 0xRRGGBB, or 'owner' for the owner's banner colour. */
export type ShapeColor = number | 'owner'

/** One filled shape, in tiles. A polygon's `points` are x, y pairs. */
export type Shape =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly color: ShapeColor }
  | { readonly kind: 'circle'; readonly x: number; readonly y: number; readonly r: number; readonly color: ShapeColor }
  | { readonly kind: 'poly'; readonly points: readonly number[]; readonly color: ShapeColor }

const TUFT = 0x3d6b2c
const CROWN = 0x3f7d32
const TRUNK = 0x5b3a1e
const BERRY = 0xd94f8a
const ROCK = 0x6b7280
const GOLD_ROCK = 0xa16207
const FLECK = 0xfde047
const RIPPLE = 0x5b8bb8
const ROOF = 0x374151
const DOOR = 0x3f2a14
const PALE = 0xf3f4f6
const CROP = 0xa3a13a
const LOG = 0x8b5a2b
const DARK = 0x111827
const RED = 0xdc2626

/** A number in [0, 1) that depends only on (x, y, salt). */
function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** A whole number from `min` to `max` for this tile and salt. */
const pick = (x: number, y: number, salt: number, min: number, max: number) => min + Math.floor(hash(x, y, salt) * (max - min + 1))

/** A spot for item `i` of `n` in its own column of the tile, nudged by the hash, keeping `margin` clear of the edges. */
function spot(x: number, y: number, i: number, n: number, margin: number): [number, number] {
  const width = (1 - 2 * margin) / n
  return [margin + width * (i + hash(x, y, 10 + i)), margin + (1 - 2 * margin) * hash(x, y, 20 + i)]
}

/** The detail drawn over tile `tile` at (x, y). Building sites have none. */
export function tileArt(tile: number, x: number, y: number): Shape[] {
  const shapes: Shape[] = []
  switch (tile) {
    case Tile.Grass: {
      const n = pick(x, y, 1, 0, 2)
      for (let i = 0; i < n; i++) {
        const [cx, cy] = spot(x, y, i, n, 0.15)
        shapes.push({ kind: 'poly', points: [cx - 0.06, cy + 0.06, cx, cy - 0.08, cx + 0.06, cy + 0.06], color: TUFT })
      }
      break
    }
    case Tile.Forest: {
      const n = pick(x, y, 2, 2, 3)
      for (let i = 0; i < n; i++) {
        const [cx, cy] = spot(x, y, i, n, 0.2)
        shapes.push({ kind: 'rect', x: cx - 0.04, y: cy, w: 0.08, h: 0.18, color: TRUNK })
        shapes.push({ kind: 'circle', x: cx, y: cy, r: 0.17, color: CROWN })
      }
      break
    }
    case Tile.Berries: {
      shapes.push({ kind: 'circle', x: 0.5, y: 0.5, r: 0.38, color: CROWN })
      const n = pick(x, y, 3, 3, 5)
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * 2 * Math.PI + hash(x, y, 4)
        shapes.push({ kind: 'circle', x: 0.5 + 0.22 * Math.cos(angle), y: 0.5 + 0.22 * Math.sin(angle), r: 0.08, color: BERRY })
      }
      break
    }
    case Tile.Stone: {
      const n = pick(x, y, 5, 2, 3)
      for (let i = 0; i < n; i++) {
        const [cx, cy] = spot(x, y, i, n, 0.22)
        shapes.push({ kind: 'poly', points: [cx - 0.18, cy + 0.12, cx - 0.1, cy - 0.12, cx + 0.12, cy - 0.14, cx + 0.18, cy + 0.12], color: ROCK })
      }
      break
    }
    case Tile.Gold: {
      shapes.push({ kind: 'poly', points: [0.15, 0.8, 0.3, 0.3, 0.7, 0.25, 0.85, 0.8], color: GOLD_ROCK })
      const n = pick(x, y, 6, 2, 4)
      for (let i = 0; i < n; i++) {
        const [cx, cy] = spot(x, y, i, n, 0.35)
        shapes.push({ kind: 'circle', x: cx, y: cy, r: 0.06, color: FLECK })
      }
      break
    }
    case Tile.Water: {
      const n = pick(x, y, 7, 1, 2)
      for (let i = 0; i < n; i++) {
        const [cx, cy] = spot(x, y, i, n, 0.25)
        shapes.push({ kind: 'rect', x: cx - 0.15, y: cy, w: 0.3, h: 0.05, color: RIPPLE })
      }
      break
    }
  }
  return shapes
}

/** A thin bar from (x1, y1) to (x2, y2), `w` tiles wide, as a polygon. */
function bar(x1: number, y1: number, x2: number, y2: number, w: number, color: ShapeColor): Shape {
  const length = Math.hypot(x2 - x1, y2 - y1)
  const nx = (-(y2 - y1) / length) * (w / 2)
  const ny = ((x2 - x1) / length) * (w / 2)
  return { kind: 'poly', points: [x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny], color }
}

/** The silhouette shapes for `kind`, drawn over the owner-coloured base, on a footprint `size` tiles square. */
export function buildingArt(kind: BuildingKind, size: number): Shape[] {
  // Designed on a unit square, then scaled to the footprint.
  const unit = UNIT_ART[kind]
  return unit.map((s) => {
    if (s.kind === 'rect') return { ...s, x: s.x * size, y: s.y * size, w: s.w * size, h: s.h * size }
    if (s.kind === 'circle') return { ...s, x: s.x * size, y: s.y * size, r: s.r * size }
    return { ...s, points: s.points.map((p) => p * size) }
  })
}

/** Each building's silhouette on a 1 × 1 square. */
const UNIT_ART: Readonly<Record<BuildingKind, readonly Shape[]>> = {
  townCenter: [
    { kind: 'poly', points: [0.1, 0.45, 0.5, 0.12, 0.9, 0.45], color: ROOF },
    { kind: 'rect', x: 0.42, y: 0.62, w: 0.16, h: 0.3, color: DOOR },
    { kind: 'rect', x: 0.2, y: 0.55, w: 0.12, h: 0.12, color: PALE },
    { kind: 'rect', x: 0.68, y: 0.55, w: 0.12, h: 0.12, color: PALE },
  ],
  house: [
    { kind: 'poly', points: [0.12, 0.5, 0.5, 0.15, 0.88, 0.5], color: ROOF },
    { kind: 'rect', x: 0.42, y: 0.62, w: 0.16, h: 0.26, color: DOOR },
  ],
  farm: [
    { kind: 'rect', x: 0.15, y: 0.2, w: 0.7, h: 0.1, color: CROP },
    { kind: 'rect', x: 0.15, y: 0.45, w: 0.7, h: 0.1, color: CROP },
    { kind: 'rect', x: 0.15, y: 0.7, w: 0.7, h: 0.1, color: CROP },
  ],
  lumberCamp: [
    { kind: 'circle', x: 0.3, y: 0.62, r: 0.13, color: LOG },
    { kind: 'circle', x: 0.6, y: 0.62, r: 0.13, color: LOG },
    { kind: 'circle', x: 0.45, y: 0.38, r: 0.13, color: LOG },
  ],
  mine: [
    { kind: 'poly', points: [0.25, 0.88, 0.25, 0.5, 0.5, 0.28, 0.75, 0.5, 0.75, 0.88], color: DARK },
    { kind: 'rect', x: 0.2, y: 0.84, w: 0.6, h: 0.06, color: LOG },
  ],
  barracks: [
    bar(0.2, 0.85, 0.8, 0.15, 0.06, LOG),
    bar(0.2, 0.15, 0.8, 0.85, 0.06, LOG),
    { kind: 'poly', points: [0.8, 0.15, 0.7, 0.2, 0.75, 0.25], color: PALE },
    { kind: 'poly', points: [0.2, 0.15, 0.3, 0.2, 0.25, 0.25], color: PALE },
  ],
  archeryRange: [
    { kind: 'circle', x: 0.5, y: 0.5, r: 0.32, color: PALE },
    { kind: 'circle', x: 0.5, y: 0.5, r: 0.21, color: RED },
    { kind: 'circle', x: 0.5, y: 0.5, r: 0.09, color: PALE },
  ],
  stable: [
    { kind: 'poly', points: [0.25, 0.85, 0.25, 0.4, 0.5, 0.18, 0.75, 0.4, 0.75, 0.85, 0.62, 0.85, 0.62, 0.45, 0.5, 0.34, 0.38, 0.45, 0.38, 0.85], color: ROOF },
  ],
  tower: [
    { kind: 'rect', x: 0.15, y: 0.12, w: 0.18, h: 0.18, color: ROOF },
    { kind: 'rect', x: 0.41, y: 0.12, w: 0.18, h: 0.18, color: ROOF },
    { kind: 'rect', x: 0.67, y: 0.12, w: 0.18, h: 0.18, color: ROOF },
    { kind: 'rect', x: 0.42, y: 0.5, w: 0.16, h: 0.22, color: DARK },
  ],
  workshop: [
    { kind: 'circle', x: 0.5, y: 0.52, r: 0.3, color: LOG },
    { kind: 'circle', x: 0.5, y: 0.52, r: 0.2, color: 'owner' },
    { kind: 'circle', x: 0.5, y: 0.52, r: 0.07, color: LOG },
  ],
  raiderCamp: [
    { kind: 'poly', points: [0.1, 0.8, 0.3, 0.35, 0.5, 0.8], color: LOG },
    { kind: 'poly', points: [0.5, 0.8, 0.7, 0.3, 0.9, 0.8], color: LOG },
    { kind: 'poly', points: [0.25, 0.8, 0.3, 0.6, 0.35, 0.8], color: DARK },
  ],
}
