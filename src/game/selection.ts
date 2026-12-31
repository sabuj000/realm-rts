/**
 * Selection: which units or building a click or a dragged box picks, and control groups
 * (saved selections recalled with the number keys).
 *
 * This is interface state, not game state: it lives outside the world and is
 * never sent to the simulation. All positions are in tiles.
 */
import { footprint, type Building } from '../sim/buildings.ts'
import { statsOf, type Unit } from '../sim/units.ts'

/** A rectangle in tiles; the corners may be given in any order (any drag direction). */
export type Rect = { x1: number; y1: number; x2: number; y2: number }

/** A mouse movement shorter than this many pixels on both axes is a click, not a drag. */
export const CLICK_DRAG_THRESHOLD_PX = 4

/** Saved selections by number key (1–9). */
export type ControlGroups = ReadonlyMap<number, readonly number[]>

/**
 * Returns the id of `player`'s unit under `point`, or `null`.
 * Where units overlap, the one with the highest id wins, because it is drawn on top.
 */
export function unitAt(units: readonly Unit[], player: number, point: { x: number; y: number }): number | null {
  let hit: number | null = null
  for (const u of units) {
    if (u.owner !== player) continue
    if (Math.hypot(u.x - point.x, u.y - point.y) <= statsOf(u.kind).radius) hit = u.id // later ids override earlier ones
  }
  return hit
}

/** Returns the id of `player`'s building covering the tile under `point`, or `null`. */
export function buildingAt(buildings: readonly Building[], player: number, point: { x: number; y: number }): number | null {
  const x = Math.floor(point.x)
  const y = Math.floor(point.y)
  for (const b of buildings) {
    if (b.owner !== player) continue
    const r = footprint(b)
    if (x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) return b.id
  }
  return null
}

/**
 * A picture on the map that a click may pick, as Detailed graphics drew it
 * this frame: its box in tiles, its draw depth, and which points of it are
 * opaque (not shadow or empty corner).
 */
export type Pickable = {
  readonly kind: 'unit' | 'building'
  readonly id: number
  readonly owner: number
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly depth: number
  readonly solid: (point: { x: number; y: number }) => boolean
}

/**
 * What a click at `point` (in tiles) selects among `player`'s pictures in
 * Detailed graphics: the frontmost (deepest-drawn) picture that is opaque at
 * the point, so a click always takes what the player sees there. Null on
 * empty ground.
 */
export function pickAt(pictures: readonly Pickable[], player: number, point: { x: number; y: number }): { unit: number } | { building: number } | null {
  let best: Pickable | null = null
  for (const p of pictures) {
    if (p.owner !== player || point.x < p.left || point.x >= p.right || point.y < p.top || point.y >= p.bottom) continue
    if (best && p.depth <= best.depth) continue
    if (p.solid(point)) best = p
  }
  if (!best) return null
  return best.kind === 'unit' ? { unit: best.id } : { building: best.id }
}

/** Returns the ids of `player`'s units whose centres lie inside `box`, sorted. */
export function unitsInBox(units: readonly Unit[], player: number, box: Rect): number[] {
  const left = Math.min(box.x1, box.x2)
  const right = Math.max(box.x1, box.x2)
  const top = Math.min(box.y1, box.y2)
  const bottom = Math.max(box.y1, box.y2)
  return units
    .filter((u) => u.owner === player && u.x >= left && u.x <= right && u.y >= top && u.y <= bottom)
    .map((u) => u.id)
    .sort((a, b) => a - b)
}

/** True if the pointer moved less than the drag threshold between press and release. */
export function isClick(downPx: { x: number; y: number }, upPx: { x: number; y: number }): boolean {
  return Math.abs(upPx.x - downPx.x) < CLICK_DRAG_THRESHOLD_PX && Math.abs(upPx.y - downPx.y) < CLICK_DRAG_THRESHOLD_PX
}

/** Returns `groups` with `ids` saved under `key`; keys other than 1–9 return `groups` unchanged. */
export function saveGroup(groups: ControlGroups, key: number, ids: readonly number[]): ControlGroups {
  if (!Number.isInteger(key) || key < 1 || key > 9) return groups
  return new Map(groups).set(key, [...ids])
}

/** Returns the ids saved under `key` that still belong to a unit on the map. */
export function recallGroup(groups: ControlGroups, key: number, units: readonly Unit[]): number[] {
  const existing = new Set(units.map((u) => u.id))
  return (groups.get(key) ?? []).filter((id) => existing.has(id))
}
