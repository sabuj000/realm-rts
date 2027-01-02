/**
 * Rules for the battlefield effects under Detailed graphics: where hits,
 * fires and tracks happen, whether the human side may see them, where the
 * ground is muddy, and which effects are on for the graphics setting, the
 * player's motion preference and the frame-rate guard.
 *
 * Pure: the Phaser classes under `src/render/effects/` only draw what these
 * say. The fog rule is the one the sprites and sounds use: the human's own
 * team is always shown, anyone else only where the human sees now, so no
 * effect gives away a hidden move, even on explored ground.
 */
import { canSee, type Fog } from './fog.ts'
import { TILE_PX } from '../render/coords.ts'
import { sampleWetness, type GroundField } from '../render/ground/model.ts'
import { buildingStats, isComplete, type Building } from '../sim/buildings.ts'
import type { World } from '../sim/world.ts'
import type { Graphics } from '../save/progress.ts'

/** Where something was struck, in world pixels. */
export type Hit = { readonly x: number; readonly y: number }

/** Share of full hp below which a complete building burns. */
const BURN_BELOW = 0.5
/** Wetness above which the ground is mud: dark prints and mud flecks instead of dust. */
const MUD_WETNESS = 0.4
/** Frames the frame-rate guard judges over. */
const GUARD_FRAMES = 120
/**
 * A median frame longer than this (under 25 frames a second) steps the
 * effects down. Above a 30 fps frame (33 ms), so a display capped at 30 by
 * a battery saver keeps its effects.
 */
const SLOW_FRAME_MS = 40

/** True when something of `owner`'s at tile position (x, y) may be shown: the same answer as `spriteVisible`. */
export function trailVisible(world: World, fog: Fog | undefined, owner: number, x: number, y: number): boolean {
  return !fog || world.teams[owner] === world.teams[0] || canSee(fog, x, y)
}

/** True when any tile of building `b` may be shown, as `footprintVisible` answers. */
function buildingVisible(world: World, fog: Fog, b: Building): boolean {
  return world.teams[b.owner] === world.teams[0] || footprintSeen(fog, b)
}

/** The centre of building `b`, in world pixels. */
function centreOf(b: Building): Hit {
  const half = buildingStats(b.kind).size / 2
  return { x: (b.x + half) * TILE_PX, y: (b.y + half) * TILE_PX }
}

/** Every unit or building the human can see now whose hp dropped between two ticks, at its position. */
export function hitsBetween(prev: World, next: World, fog: Fog): Hit[] {
  const hits: Hit[] = []
  const unitHp = new Map(prev.units.map((u) => [u.id, u.hp]))
  for (const u of next.units) {
    const before = unitHp.get(u.id)
    if (before !== undefined && u.hp < before && trailVisible(next, fog, u.owner, u.x, u.y)) hits.push({ x: u.x * TILE_PX, y: u.y * TILE_PX })
  }
  const buildingHp = new Map(prev.buildings.map((b) => [b.id, b.hp]))
  for (const b of next.buildings) {
    const before = buildingHp.get(b.id)
    if (before !== undefined && b.hp < before && buildingVisible(next, fog, b)) hits.push(centreOf(b))
  }
  return hits
}

/** A fire: its building's id, the centre in world pixels, and the footprint's size in tiles. */
export type Fire = { readonly id: number; readonly x: number; readonly y: number; readonly size: number }

/** True when complete building `b` is below half its hp, so it burns. */
function isBurning(b: Building): boolean {
  return isComplete(b) && b.hp < buildingStats(b.kind).hp * BURN_BELOW
}

/** The fire on building `b`. */
function fireOf(b: Building): Fire {
  return { id: b.id, ...centreOf(b), size: buildingStats(b.kind).size }
}

/** Complete buildings the human can see now that are below half their hp: they smoke and burn. */
export function burning(world: World, fog: Fog): Fire[] {
  return world.buildings.filter((b) => isBurning(b) && buildingVisible(world, fog, b)).map(fireOf)
}

/** How long the ruin of a building that fell while burning keeps smouldering. */
export const SMOULDER_MS = 20_000

/** A fallen building still smouldering until `untilMs`; `building` is how it stood, for the fog rule. */
export type Ruin = Fire & { readonly untilMs: number; readonly building: Building; readonly own: boolean }

/** Buildings burning where the human could see them in `prev` that are gone in `next`: their ruins smoulder from `nowMs`. */
export function fallen(prev: World, next: World, fog: Fog, nowMs: number): Ruin[] {
  const standing = new Set(next.buildings.map((b) => b.id))
  return prev.buildings
    .filter((b) => !standing.has(b.id) && isBurning(b) && buildingVisible(prev, fog, b))
    .map((b) => ({ ...fireOf(b), untilMs: nowMs + SMOULDER_MS, building: b, own: prev.teams[b.owner] === prev.teams[0] }))
}

/** The ruins still smouldering at `nowMs` that the human can see now (their own always). */
export function smouldering(ruins: readonly Ruin[], fog: Fog, nowMs: number): Fire[] {
  return ruins
    .filter((r) => r.untilMs > nowMs && (r.own || footprintSeen(fog, r.building)))
    .map((r) => ({ id: r.id, x: r.x, y: r.y, size: r.size }))
}

/** True when any tile of `b`'s footprint is in sight now. */
function footprintSeen(fog: Fog, b: Building): boolean {
  const size = buildingStats(b.kind).size
  for (let y = b.y; y < b.y + size; y++) for (let x = b.x; x < b.x + size; x++) if (canSee(fog, x + 0.5, y + 0.5)) return true
  return false
}

/**
 * Points every `spacingPx` along the move from `from` to `to`, not counting
 * `from` and ending at the last full step: where a walker's prints go.
 */
export function trailPoints(from: { x: number; y: number }, to: { x: number; y: number }, spacingPx: number): { x: number; y: number }[] {
  const dx = to.x - from.x, dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  const points: { x: number; y: number }[] = []
  for (let d = spacingPx; d <= length + 1e-9; d += spacingPx) points.push({ x: from.x + (dx * d) / length, y: from.y + (dy * d) / length })
  return points
}

/** Pixels between prints. */
const PRINT_SPACING_PX = 4
/** A jump longer than this in one step (unstacking, a unit seen again) leaves no trail. */
const MAX_STEP_PX = 48

/**
 * Where each unit's trail pen rests, and where its next prints go. A unit
 * the human can't see is forgotten, so it never draws a trail across ground
 * it crossed unseen; a jump longer than 48 px starts the pen afresh.
 */
export class TrailPen {
  private readonly last = new Map<number, { x: number; y: number }>()
  /** Direction of the last move that printed, in degrees (for the prints' angle). */
  angle = 0

  /** Unit `id` is now at (x, y) in world pixels, seen or not: the print points it laid, 4 px apart. */
  move(id: number, x: number, y: number, visible: boolean): { x: number; y: number }[] {
    if (!visible) {
      this.last.delete(id)
      return []
    }
    const prev = this.last.get(id)
    if (!prev || Math.hypot(x - prev.x, y - prev.y) > MAX_STEP_PX) {
      this.last.set(id, { x, y })
      return []
    }
    const points = trailPoints(prev, { x, y }, PRINT_SPACING_PX)
    if (points.length === 0) return points
    this.angle = (Math.atan2(y - prev.y, x - prev.x) * 180) / Math.PI
    // Keep the leftover under a full step, so slow walkers still print.
    this.last.set(id, points[points.length - 1]!)
    return points
  }

  /** Forgets units that are gone. */
  keepOnly(alive: ReadonlySet<number>): void {
    for (const id of this.last.keys()) if (!alive.has(id)) this.last.delete(id)
  }
}

/** True where the ground at world pixel (xPx, yPx) is wet enough to be mud. */
export function isMuddy(f: GroundField, xPx: number, yPx: number): boolean {
  return sampleWetness(f, xPx / TILE_PX, yPx / TILE_PX) > MUD_WETNESS
}

/**
 * How far the effects have stepped down to keep the game smooth:
 * 0 = everything; 1 = no bloom; 2 = also no mist or sun beams;
 * 3 = also no colour grading; 4 = also half the particles.
 */
export type Tier = 0 | 1 | 2 | 3 | 4

/**
 * The tier after looking at the recent frame times (ms): one step down when
 * the median of the last 120 frames is over 40 ms, otherwise unchanged. It
 * never steps back up within a match, so effects don't flicker on and off.
 */
export function nextTier(tier: Tier, frameMs: readonly number[]): Tier {
  if (tier === 4 || frameMs.length < GUARD_FRAMES) return tier
  const recent = frameMs.slice(-GUARD_FRAMES).sort((a, b) => a - b)
  const median = (recent[GUARD_FRAMES / 2 - 1]! + recent[GUARD_FRAMES / 2]!) / 2
  return median > SLOW_FRAME_MS ? ((tier + 1) as Tier) : tier
}

/** Which effects are on; `particles` is the share of particles emitted (0 to 1). */
export type EffectsOn = {
  readonly grading: boolean
  readonly bloom: boolean
  readonly mist: boolean
  readonly beams: boolean
  readonly glints: boolean
  readonly particles: number
  readonly tracks: boolean
  readonly fireGlow: boolean
}

/**
 * The effects for a match: none under Simple graphics. Reduced motion keeps
 * only the still ones (grading, tracks, a steady fire glow); each tier turns
 * off what the `Tier` comment says.
 */
export function effectsOn(graphics: Graphics, reducedMotion: boolean, tier: Tier): EffectsOn | null {
  if (graphics === 'simple') return null
  return {
    grading: tier < 3,
    bloom: tier < 1,
    mist: !reducedMotion && tier < 2,
    beams: !reducedMotion && tier < 2,
    glints: !reducedMotion,
    particles: reducedMotion ? 0 : tier < 4 ? 1 : 0.5,
    tracks: true,
    fireGlow: true,
  }
}
