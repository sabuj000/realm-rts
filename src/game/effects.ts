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
/** A median frame longer than this (under 40 frames a second) steps the effects down. */
const SLOW_FRAME_MS = 25

/** True when something of `owner`'s at tile position (x, y) may be shown: the same answer as `spriteVisible`. */
export function trailVisible(world: World, fog: Fog | undefined, owner: number, x: number, y: number): boolean {
  return !fog || world.teams[owner] === world.teams[0] || canSee(fog, x, y)
}

/** True when any tile of building `b` may be shown, as `footprintVisible` answers. */
function buildingVisible(world: World, fog: Fog, b: Building): boolean {
  if (world.teams[b.owner] === world.teams[0]) return true
  const size = buildingStats(b.kind).size
  for (let y = b.y; y < b.y + size; y++) for (let x = b.x; x < b.x + size; x++) if (canSee(fog, x + 0.5, y + 0.5)) return true
  return false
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

/** Complete buildings the human can see now that are below half their hp: they smoke and burn. */
export function burning(world: World, fog: Fog): { readonly id: number; readonly x: number; readonly y: number; readonly size: number }[] {
  return world.buildings
    .filter((b) => isComplete(b) && b.hp < buildingStats(b.kind).hp * BURN_BELOW && buildingVisible(world, fog, b))
    .map((b) => ({ id: b.id, ...centreOf(b), size: buildingStats(b.kind).size }))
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
 * the median of the last 120 frames is over 25 ms, otherwise unchanged. It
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
