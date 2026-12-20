/**
 * Selection: which units a click or a dragged box picks, and control groups
 * (saved selections recalled with the number keys).
 *
 * This is interface state, not game state: it lives outside the world and is
 * never sent to the simulation. All positions are in tiles.
 */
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
