/**
 * Missions: a level's one main goal, and whether the player has won or lost.
 *
 * `advanceMission` runs last in every tick. It looks at the finished tick and
 * settles the outcome once: after that the mission never changes, whatever
 * happens on the map. Free play has no mission.
 */
import { isComplete, type BuildingKind } from './buildings.ts'
import { RESOURCE_KINDS } from './economy.ts'
import { raidsSent } from './raids.ts'
import type { Age } from './research.ts'
import { hostile } from './teams.ts'
import type { World } from './world.ts'

/** A rectangle of tiles: left, top, width, height. */
export type Rect = readonly [x: number, y: number, w: number, h: number]

/** What a level asks of the player (player 0). */
export type Goal =
  | { readonly type: 'gather'; readonly amount: number }
  | { readonly type: 'train'; readonly building: BuildingKind; readonly count: number }
  | { readonly type: 'survive'; readonly raids: number }
  | { readonly type: 'destroy'; readonly kind: BuildingKind; readonly owner: number }
  | { readonly type: 'age'; readonly age: Age }
  | { readonly type: 'escort'; readonly to: Rect }
  | { readonly type: 'hold'; readonly flags: readonly (readonly [number, number])[]; readonly radius: number; readonly ticks: number }
  | { readonly type: 'defeat'; readonly players: readonly number[] }

/** Where a mission stands. */
export type Outcome = 'playing' | 'won' | 'lost'

/** A level's goal and its progress. */
export type Mission = {
  readonly goal: Goal
  readonly outcome: Outcome
  /** For a `hold` goal: the first tick of the current spell with every flag held, else null. */
  readonly heldSince: number | null
  /** The tick the outcome was settled, while it is `playing` null. */
  readonly endTick: number | null
}

/** The human player, whose goal it is. */
const HUMAN = 0
/** The bandits, who send raids. */
const BANDITS = 1

/** A mission for `goal`, not yet started. */
export function newMission(goal: Goal): Mission {
  return { goal, outcome: 'playing', heldSince: null, endTick: null }
}

/** True when `player` owns no buildings, finished or not. */
const homeless = (world: World, player: number): boolean => !world.buildings.some((b) => b.owner === player)

/**
 * The player who holds a flag: the one player with units within `radius` of
 * the flag tile's centre and no enemy units there. Null when nobody, or
 * enemies on both sides, are in range.
 */
export function flagHolder(world: World, flag: readonly [number, number], radius: number): number | null {
  const cx = flag[0] + 0.5
  const cy = flag[1] + 0.5
  const reach = radius * radius
  let holder: number | null = null
  for (const u of world.units) {
    if ((u.x - cx) ** 2 + (u.y - cy) ** 2 > reach) continue
    if (holder === null) holder = u.owner
    else if (hostile(world, holder, u.owner)) return null
  }
  return holder
}

/** True when the goal is met in `world`, which already holds this tick's `heldSince`. */
export function goalMet(world: World, goal: Goal, heldSince: number | null = world.mission?.heldSince ?? null): boolean {
  const me = world.players[HUMAN]!
  switch (goal.type) {
    case 'gather':
      return RESOURCE_KINDS.every((k) => me.gathered[k] >= goal.amount)
    case 'train': {
      const soldiers = Object.entries(me.trained).reduce((n, [kind, count]) => (kind === 'worker' ? n : n + (count ?? 0)), 0)
      const built = world.buildings.some((b) => b.owner === HUMAN && b.kind === goal.building && isComplete(b))
      return built && soldiers >= goal.count
    }
    case 'survive': {
      if (world.units.some((u) => u.owner === BANDITS)) return false
      const camp = world.buildings.some((b) => b.owner === BANDITS && b.kind === 'raiderCamp')
      return !camp || raidsSent(world) >= goal.raids
    }
    case 'destroy':
      return !world.buildings.some((b) => b.owner === goal.owner && b.kind === goal.kind)
    case 'age':
      return me.age >= goal.age
    case 'escort': {
      const [x, y, w, h] = goal.to
      return world.units.some((u) => u.owner === HUMAN && u.kind === 'caravan' && u.x >= x && u.x < x + w && u.y >= y && u.y < y + h)
    }
    case 'hold':
      // Counting the first held tick, so a spell that starts on tick t wins on tick t + ticks − 1.
      return heldSince !== null && world.tick - heldSince + 1 >= goal.ticks
    case 'defeat':
      return goal.players.every((p) => homeless(world, p))
  }
}

/** True when the player has lost: no buildings left, or, on an escort, no caravan left. */
export function missionLost(world: World, goal: Goal): boolean {
  if (homeless(world, HUMAN)) return true
  return goal.type === 'escort' && !world.units.some((u) => u.owner === HUMAN && u.kind === 'caravan')
}

/** One tick of the mission: keeps a `hold` goal's spell up to date, then settles a win (checked first) or a loss. */
export function advanceMission(world: World): World {
  const mission = world.mission
  if (!mission || mission.outcome !== 'playing') return world
  let heldSince = mission.heldSince
  if (mission.goal.type === 'hold') {
    const { flags, radius } = mission.goal
    const all = flags.every((f) => flagHolder(world, f, radius) === HUMAN)
    heldSince = all ? (heldSince ?? world.tick) : null
  }
  const outcome: Outcome = goalMet(world, mission.goal, heldSince) ? 'won' : missionLost(world, mission.goal) ? 'lost' : 'playing'
  if (outcome === 'playing' && heldSince === mission.heldSince) return world
  return { ...world, mission: { ...mission, heldSince, outcome, endTick: outcome === 'playing' ? null : world.tick } }
}
