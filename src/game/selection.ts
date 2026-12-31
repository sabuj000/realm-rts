/**
 * Selection: which units or building a click or a dragged box picks, and control groups
 * (saved selections recalled with the number keys).
 *
 * This is interface state, not game state: it lives outside the world and is
 * never sent to the simulation. All positions are in tiles.
 */
import { footprint, type Building } from '../sim/buildings.ts'
import { statsOf, type Unit } from '../sim/units.ts'
import sprites from '../data/sprites.json' with { type: 'json' }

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

/** How far below its foot a unit's picture reaches, in tiles: its boots and shadow. */
const BELOW_FOOT = 0.15

/**
 * What a click at `point` (in tiles) selects among `player`'s things in
 * Detailed graphics, where pictures rise above the tiles they stand on: the
 * unit or building whose picture covers the point, judged by the visible
 * boxes in `sprites.json`. Where pictures overlap, the one drawn in front
 * wins: the lower foot on screen, then the higher id. Null on empty ground.
 */
export function pickAt(units: readonly Unit[], buildings: readonly Building[], player: number, point: { x: number; y: number }): { unit: number } | { building: number } | null {
  let best: { foot: number; id: number; hit: { unit: number } | { building: number } } | null = null
  const consider = (foot: number, id: number, hit: { unit: number } | { building: number }): void => {
    if (!best || foot > best.foot || (foot === best.foot && id > best.id)) best = { foot, id, hit }
  }
  for (const u of units) {
    if (u.owner !== player) continue
    const [w = 0, h = 0] = sprites.unitBox[u.kind]
    if (Math.abs(point.x - u.x) <= w / 2 && point.y <= u.y + BELOW_FOOT && point.y >= u.y - h) consider(u.y, u.id, { unit: u.id })
  }
  for (const b of buildings) {
    if (b.owner !== player) continue
    const r = footprint(b)
    const top = r.y - sprites.buildingHeight[b.kind]
    if (point.x >= r.x && point.x < r.x + r.w && point.y >= top && point.y < r.y + r.h) consider(r.y + r.h, b.id, { building: b.id })
  }
  return (best as { hit: { unit: number } | { building: number } } | null)?.hit ?? null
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
