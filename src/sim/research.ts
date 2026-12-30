/**
 * Ages and research. Advancing to a new age is a research like any upgrade:
 * it is queued at a building in the same queue as training, paid for when
 * queued, refunded if cancelled, and applied to its player when it finishes.
 * Names, costs, times and effects live in `src/data/research.json`.
 */
import data from '../data/research.json' with { type: 'json' }
import { isComplete, QUEUE_LIMIT, type Building, type BuildingKind } from './buildings.ts'
import type { ResearchCommand } from './commands.ts'
import { canAfford, spend, type Cost, type ResourceKind } from './economy.ts'
import type { UnitClass, UnitKind } from './units.ts'
import type { World } from './world.ts'

/** An age: 0 is Settlement, 1 Kingdom, 2 Empire. */
export type Age = 0 | 1 | 2

/** The ages' names, by age number. */
export const AGE_NAMES: readonly string[] = data.ages

/** Research types. */
export type ResearchId = keyof typeof data.research

/** Every research, in the order of the data file. */
export const RESEARCH_IDS = Object.keys(data.research) as ResearchId[]

/** One change a finished research makes to its player's units, towers or gathering. */
export type Effect = {
  readonly stat: 'attack' | 'armor' | 'range' | 'carry' | 'gatherPercent'
  readonly add: number
  /** Which units, towers or resource it applies to; exactly one is set. */
  readonly class?: UnitClass
  readonly kind?: UnitKind
  readonly building?: BuildingKind
  readonly resource?: ResourceKind
}

/** A research's data. */
export type ResearchStats = {
  readonly name: string
  /** The building kind where it is researched. */
  readonly at: BuildingKind
  /** The age a player must have reached to start it. */
  readonly age: Age
  readonly cost: Cost
  readonly researchTicks: number
  /** Age advances only: the age reached when it finishes. */
  readonly advancesTo?: Age
  readonly effects: readonly Effect[]
}

/** The data for research `id`. */
export function researchStats(id: ResearchId): ResearchStats {
  return data.research[id] as ResearchStats
}

/** Why a research can't be started: see `researchProblem`. */
export type ResearchProblem = 'building' | 'age' | 'done' | 'queued' | 'full' | 'cost'

/** True if any of `player`'s buildings has `id` in its queue. */
function isQueued(world: World, player: number, id: ResearchId): boolean {
  return world.buildings.some((b) => b.owner === player && b.queue.some((q) => 'research' in q && q.research === id))
}

/**
 * Why `player` can't start research `id` at building `buildingId` now, or null
 * if it can. Checked in order: the building, the age (an age advance needs the
 * age just below it), already done, already queued anywhere, a full queue, the cost.
 */
export function researchProblem(world: World, player: number, buildingId: number, id: ResearchId): ResearchProblem | null {
  const stats = researchStats(id)
  const b: Building | undefined = world.buildings.find((x) => x.id === buildingId)
  const owner = world.players[player]
  if (!owner || !b || b.owner !== player || !isComplete(b) || b.kind !== stats.at) return 'building'
  if (owner.age < stats.age || (stats.advancesTo !== undefined && owner.age !== stats.advancesTo - 1)) return 'age'
  if (owner.researched.includes(id)) return 'done'
  if (isQueued(world, player, id)) return 'queued'
  if (b.queue.length >= QUEUE_LIMIT) return 'full'
  if (!canAfford(owner.stock, stats.cost)) return 'cost'
  return null
}

/** Applies a research order: queues the research and pays for it, if nothing stops it. */
export function applyResearch(world: World, command: ResearchCommand): World {
  if (researchProblem(world, command.player, command.buildingId, command.research) !== null) return world
  const stats = researchStats(command.research)
  return {
    ...world,
    players: world.players.map((p, i) => (i === command.player ? { ...p, stock: spend(p.stock, stats.cost) } : p)),
    buildings: world.buildings.map((b) =>
      b.id === command.buildingId ? { ...b, queue: [...b.queue, { research: command.research, ticksLeft: stats.researchTicks }] } : b,
    ),
  }
}
