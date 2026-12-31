/**
 * Which frame each thing on the map shows in Detailed graphics: a unit's pose,
 * facing and frame, a resource's stage, a building's stage, and the stumps
 * left where trees were cut. Pure functions of the world, so they are tested
 * without Phaser. Frame names are those of `frames.ts`.
 */
import { buildingStats, footprint, isComplete, type Building } from '../sim/buildings.ts'
import { TILE_AMOUNT } from '../sim/economy.ts'
import { Tile, type Terrain } from '../sim/terrain.ts'
import { statsOf, type Unit } from '../sim/units.ts'
import type { World } from '../sim/world.ts'
import type { Graphics } from '../save/progress.ts'
import { canSee, type Fog } from '../game/fog.ts'
import { TREE_VARIANTS } from './frames.ts'

/** Below this a movement is treated as none. */
const STILL = 1e-6
/** How long each frame of a walk or a work cycle shows. */
const FRAME_MS = 150

/**
 * The direction 0–7 (0 south, then clockwise through west, north and east)
 * nearest to the movement (`dx`, `dy`), with y growing south; `previous` when
 * there is no movement.
 */
export function facingOf(dx: number, dy: number, previous: number): number {
  if (Math.abs(dx) < STILL && Math.abs(dy) < STILL) return previous
  const eighths = Math.round((Math.atan2(dy, dx) - Math.PI / 2) / (Math.PI / 4))
  return ((eighths % 8) + 8) % 8
}

/** The facing from (`x`, `y`) toward (`tx`, `ty`), or null when they coincide. */
function toward(x: number, y: number, tx: number, ty: number): number | null {
  return Math.abs(tx - x) < STILL && Math.abs(ty - y) < STILL ? null : facingOf(tx - x, ty - y, 0)
}

/** The centre of a building, in tiles. */
function centreOf(b: Building): { x: number; y: number } {
  const r = footprint(b)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

/** The tool pose for each resource a worker gathers by hand. */
const WORK_POSE = { wood: 'work-wood', stone: 'work-mine', gold: 'work-mine', food: 'work-berries' } as const

/**
 * The pose `unit` shows, and the way it faces, judged from its position on the
 * tick before (`prev`) and its task. `facing` is null when nothing gives a
 * direction, so the caller keeps the last one.
 */
export function unitPose(prev: Unit | undefined, unit: Unit, world: World): { pose: string; facing: number | null } {
  const dx = prev ? unit.x - prev.x : 0
  const dy = prev ? unit.y - prev.y : 0
  if (Math.abs(dx) >= STILL || Math.abs(dy) >= STILL) {
    return { pose: unit.kind === 'worker' && unit.carrying ? 'carry' : 'walk', facing: facingOf(dx, dy, 0) }
  }
  const task = unit.task
  if (task.type === 'gather' && task.phase === 'working') {
    return { pose: task.fromFarm ? 'work-farm' : WORK_POSE[task.kind], facing: toward(unit.x, unit.y, task.target.x + 0.5, task.target.y + 0.5) }
  }
  if (task.type === 'build') {
    const site = world.buildings.find((b) => b.id === task.buildingId)
    const c = site ? centreOf(site) : null
    return { pose: 'work-build', facing: c ? toward(unit.x, unit.y, c.x, c.y) : null }
  }
  if (task.type === 'attack') {
    const t = task.target
    const at = t.kind === 'unit' ? world.units.find((u) => u.id === t.id) : (() => { const b = world.buildings.find((b) => b.id === t.id); return b ? centreOf(b) : undefined })()
    if (at) return { pose: 'attack', facing: toward(unit.x, unit.y, at.x, at.y) }
  }
  // A healer has no attack task; its cooldown runs only after it heals.
  if (unit.kind === 'healer' && (unit.cooldown ?? 0) > 0) return { pose: 'attack', facing: null }
  return { pose: 'idle', facing: null }
}

/**
 * The frame index of `pose` for `unit` at `timeMs`. Attacks follow the unit's
 * cooldown so the blow lands on the tick the sim strikes; walks and work
 * cycle on the clock, offset per unit so a crowd doesn't step in time.
 */
export function poseFrame(pose: string, unit: Unit, timeMs: number): number {
  if (pose === 'idle' || pose === 'die') return 0
  if (pose === 'attack') {
    const t = statsOf(unit.kind).attackTicks
    const c = unit.cooldown ?? 0
    if (c > t - 4) return 3
    if (c === 0) return 0
    if (c <= 4) return 2
    if (c <= 12) return 1
    return 0
  }
  return (Math.floor(timeMs / FRAME_MS) + (unit.id % 4)) % 4
}

/** True when `owner`'s units are raiders: neither the human, nor a computer opponent, nor on the human's team. */
export function isBandit(world: World, owner: number): boolean {
  return owner !== 0 && !world.opponents.some((o) => o.player === owner) && world.teams[owner] !== world.teams[0]
}

/** Which third of `full` has been used up: 0, 1 or 2. */
function thirdUsed(taken: number, full: number): 0 | 1 | 2 {
  return taken * 3 >= full * 2 ? 2 : taken * 3 >= full ? 1 : 0
}

/** A stable hash of a tile position, so a forest tile always grows the same tree. */
function tileHash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * The nature frame for the resource on tile `index` at (`x`, `y`), or null
 * when the tile holds none. Deposits and bushes shrink by thirds as they are
 * gathered.
 */
export function resourceFrame(tile: number, index: number, world: World, x: number, y: number): string | null {
  const taken = world.taken.get(index) ?? 0
  switch (tile) {
    case Tile.Forest: {
      const h = tileHash(x, y)
      return `tree/${h & 1 ? 'pine' : 'oak'}/${(h >>> 1) % TREE_VARIANTS}`
    }
    case Tile.Berries: return `berries/${['full', 'half', 'bare'][thirdUsed(taken, TILE_AMOUNT.berries)]}`
    case Tile.Stone: return `stone/${thirdUsed(taken, TILE_AMOUNT.stone)}`
    case Tile.Gold: return `gold/${thirdUsed(taken, TILE_AMOUNT.gold)}`
    default: return null
  }
}

/** The building stage frame: scaffolding until complete, then a farm thins as its food is eaten. */
export function buildingStage(b: Building): string {
  if (!isComplete(b)) return 'construct'
  if (b.kind !== 'farm' || b.food === undefined) return 'built'
  const used = thirdUsed(buildingStats('farm').food - b.food, buildingStats('farm').food)
  return ['built', 'built-half', 'built-low'][used]!
}

/**
 * The tiles showing a stump after the terrain changed from `before` to
 * `after`: a forest tile that became grass gains one; a stump stays until
 * its tile is anything but grass (a building put on it).
 */
export function stumpsAfter(before: Terrain, after: Terrain, stumps: ReadonlySet<number>): ReadonlySet<number> {
  const next = new Set<number>()
  for (const i of stumps) if (after.tiles[i] === Tile.Grass) next.add(i)
  for (let i = 0; i < after.tiles.length; i++) {
    if (before.tiles[i] === Tile.Forest && after.tiles[i] === Tile.Grass) next.add(i)
  }
  return next
}

/**
 * The graphics actually drawn: Simple when the sprite sheets failed to load,
 * or when the renderer can't tint (Phaser's Canvas renderer, used without
 * WebGL), where every side's team colour would vanish.
 */
export function fallbackGraphics(chosen: Graphics, loadFailed: boolean, canTint = true): Graphics {
  return loadFailed || !canTint ? 'simple' : chosen
}

/** True when something of `owner`'s at (`x`, `y`) may be drawn: always for the human's team, otherwise only where the human side sees now. */
export function spriteVisible(world: World, fog: Fog | undefined, owner: number, x: number, y: number): boolean {
  return !fog || world.teams[owner] === world.teams[0] || canSee(fog, x, y)
}

/** True when a building of `owner`'s covering `rect` (in tiles) may be drawn: always for the human's team, otherwise when any tile of it is seen now. */
export function footprintVisible(world: World, fog: Fog | undefined, owner: number, rect: { x: number; y: number; w: number; h: number }): boolean {
  if (!fog || world.teams[owner] === world.teams[0]) return true
  for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) if (canSee(fog, x + 0.5, y + 0.5)) return true
  return false
}
