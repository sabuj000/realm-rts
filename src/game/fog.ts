/**
 * Fog of war: which tiles the human side has explored, and which it can see
 * now. A tile is seen when its centre is within `sight` tiles of a unit or
 * building of a player on the human's team; a seen tile stays explored. The
 * `clear-skies` cheat shows the whole map.
 *
 * Fog is a view of the world, not a rule of it: the simulation and the
 * computer opponents never read it. It is worked out once per tick, so it is
 * updated in place rather than copied.
 */
import { buildingStats } from '../sim/buildings.ts'
import { usedCheats } from '../sim/cheats.ts'
import { statsOf } from '../sim/units.ts'
import type { World } from '../sim/world.ts'
import type { Shot } from '../sim/combat.ts'

const HUMAN = 0

/** What the human side has explored and sees, one byte per tile, row-major like `Terrain`. */
export type Fog = {
  readonly width: number
  readonly height: number
  /** 1 once a tile has been seen. */
  readonly explored: Uint8Array
  /** 1 for tiles seen now. */
  readonly visible: Uint8Array
  /** True once `clear-skies` was used: every tile is seen for the rest of the game. */
  clear: boolean
  /** Working space for the next `visible`, kept to avoid a new array every tick. */
  readonly scratch: Uint8Array
}

/** The fog at the start of `world`. */
export function createFog(world: World): Fog {
  const size = world.mapWidth * world.mapHeight
  const fog: Fog = {
    width: world.mapWidth,
    height: world.mapHeight,
    explored: new Uint8Array(size),
    visible: new Uint8Array(size),
    clear: false,
    scratch: new Uint8Array(size),
  }
  updateFog(fog, world)
  return fog
}

/** Marks in `into` every tile whose centre is within `sight` of (cx, cy). */
function stamp(fog: Fog, into: Uint8Array, cx: number, cy: number, sight: number): void {
  const r2 = sight * sight
  const x0 = Math.max(0, Math.floor(cx - sight))
  const x1 = Math.min(fog.width - 1, Math.floor(cx + sight))
  const y0 = Math.max(0, Math.floor(cy - sight))
  const y1 = Math.min(fog.height - 1, Math.floor(cy + sight))
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy
    const row = y * fog.width
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx
      if (dx * dx + dy * dy <= r2) into[row + x] = 1
    }
  }
}

/**
 * Brings `fog` up to date with `world`, in place, and says whether any tile
 * changed (so the fog needs drawing again).
 */
export function updateFog(fog: Fog, world: World): boolean {
  if (fog.clear) return false
  if (usedCheats(world, HUMAN).includes('clear-skies')) {
    fog.clear = true
    fog.visible.fill(1)
    fog.explored.fill(1)
    return true
  }
  const next = fog.scratch
  next.fill(0)
  const team = world.teams[HUMAN]
  for (const u of world.units) if (world.teams[u.owner] === team) stamp(fog, next, u.x, u.y, statsOf(u.kind).sight)
  for (const b of world.buildings) {
    if (world.teams[b.owner] !== team) continue
    const stats = buildingStats(b.kind)
    stamp(fog, next, b.x + stats.size / 2, b.y + stats.size / 2, stats.sight)
  }
  let changed = false
  for (let i = 0; i < next.length; i++) {
    const seen = next[i]!
    if (seen === fog.visible[i]) continue
    changed = true
    fog.visible[i] = seen
    if (seen) fog.explored[i] = 1
  }
  return changed
}

/** The index of the tile holding (x, y), or -1 outside the map. */
function indexOf(fog: Fog, x: number, y: number): number {
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  return tx < 0 || ty < 0 || tx >= fog.width || ty >= fog.height ? -1 : ty * fog.width + tx
}

/** True if the tile holding (x, y) is seen now; false outside the map. */
export function canSee(fog: Fog, x: number, y: number): boolean {
  const i = indexOf(fog, x, y)
  return i >= 0 && fog.visible[i] === 1
}

/** True if `shot` may be drawn: its shooter stands where the human side sees now, so an arrow never gives away a hidden tower or archer. */
export function shotShown(fog: Fog, shot: Shot): boolean {
  return canSee(fog, shot.from.x, shot.from.y)
}

/** `world` with only the units the human side could know are there: its own team's, and others' in sight. */
export function knownUnits(fog: Fog, world: World): World {
  const team = world.teams[HUMAN]
  return { ...world, units: world.units.filter((u) => world.teams[u.owner] === team || canSee(fog, u.x, u.y)) }
}

/** True if the tile holding (x, y) has ever been seen; false outside the map. */
export function hasExplored(fog: Fog, x: number, y: number): boolean {
  const i = indexOf(fog, x, y)
  return i >= 0 && fog.explored[i] === 1
}
