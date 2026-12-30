/**
 * The computer opponent's economy: it trains workers, shares them between the
 * four resources, and puts up buildings from its build order, with houses
 * whenever it is about to run out of room.
 *
 * Everything here reads the world and returns ordinary commands, which `step`
 * applies with the same rules as the human's orders.
 */
import {
  buildingStats, footprint, isComplete, placementProblem, population, populationCap, POPULATION_LIMIT, type Building, type BuildingKind,
} from '../buildings.ts'
import type { Command, ResearchCommand } from '../commands.ts'
import { settingsOf } from '../difficulty.ts'
import { canAfford, RESOURCE_KINDS, spend, type Cost, type ResourceKind, type Stock } from '../economy.ts'
import { RESEARCH_IDS, researchProblem, researchStats, type Age, type ResearchId } from '../research.ts'
import { Tile, type TilePoint } from '../terrain.ts'
import { statsOf, type Unit } from '../units.ts'
import type { Opponent, World } from '../world.ts'
import { AI } from './settings.ts'

/** The terrain tile each resource is gathered from, apart from farms. */
const TILE_OF: Readonly<Record<ResourceKind, number>> = { food: Tile.Berries, wood: Tile.Forest, stone: Tile.Stone, gold: Tile.Gold }

/** Where a camp of each kind goes: next to the resource it collects. Other buildings go by the town center. */
const NEAR_RESOURCE: Partial<Record<BuildingKind, ResourceKind>> = { lumberCamp: 'wood', mine: 'gold' }

/** The centre of a building, in tiles. */
function centreOf(b: Building): TilePoint {
  const r = footprint(b)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

/** True if no tile in the one-tile ring around the rect is a building, so a new building never seals a gap. */
function ringIsOpen(world: World, x: number, y: number, size: number): boolean {
  const { width, height, tiles } = world.terrain
  for (let ty = y - 1; ty <= y + size; ty++) {
    for (let tx = x - 1; tx <= x + size; tx++) {
      const inside = tx >= x && tx < x + size && ty >= y && ty < y + size
      if (inside || tx < 0 || ty < 0 || tx >= width || ty >= height) continue
      if (tiles[ty * width + tx] === Tile.Building) return false
    }
  }
  return true
}

/**
 * The top-left tile, within `radius` tiles of `near`, where `player` may place
 * a `kind` building with an open ring of tiles around it, nearest `near` by its
 * footprint's centre (ties: lower y, then lower x). Null if there is none.
 */
export function findSite(world: World, player: number, kind: BuildingKind, near: TilePoint, radius: number): TilePoint | null {
  const size = buildingStats(kind).size
  const limit = radius * radius
  let best: TilePoint | null = null
  let bestD = Infinity
  const top = Math.floor(near.y - radius - size)
  const left = Math.floor(near.x - radius - size)
  for (let y = top; y <= near.y + radius; y++) {
    for (let x = left; x <= near.x + radius; x++) {
      const d = (x + size / 2 - near.x) ** 2 + (y + size / 2 - near.y) ** 2
      // Scanning rows then columns in increasing order, a strict `<` keeps the tie-break; cheap checks go first.
      if (d > limit || d >= bestD || !ringIsOpen(world, x, y, size)) continue
      const problem = placementProblem(world, player, kind, x, y)
      if (problem !== null && problem !== 'cost') continue // the caller checks the cost; a site is about space
      best = { x, y }
      bestD = d
    }
  }
  return best
}

/** The tile of `kind`'s terrain nearest `from` (ties: lower index), or null. */
function nearestTile(world: World, tileType: number, from: TilePoint): TilePoint | null {
  const { width, tiles } = world.terrain
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== tileType) continue
    const d = ((i % width) + 0.5 - from.x) ** 2 + (Math.floor(i / width) + 0.5 - from.y) ** 2
    if (d < bestD) {
      best = i
      bestD = d
    }
  }
  return best < 0 ? null : { x: best % width, y: Math.floor(best / width) }
}

/**
 * Where `player`'s workers should gather `kind`, near `from`: the nearest
 * resource tile. For food, berries count only within `siteSearchRadius`; past
 * that its own farms come first, so food workers don't wander across the map.
 */
function gatherTarget(world: World, player: number, kind: ResourceKind, from: TilePoint): TilePoint | null {
  const tile = nearestTile(world, TILE_OF[kind], from)
  if (kind !== 'food') return tile
  if (tile && (tile.x + 0.5 - from.x) ** 2 + (tile.y + 0.5 - from.y) ** 2 <= AI.siteSearchRadius ** 2) return tile
  const farm = world.buildings
    .filter((b) => b.owner === player && b.kind === 'farm' && isComplete(b) && (b.food ?? 0) > 0)
    .map((b) => ({ b, d: (centreOf(b).x - from.x) ** 2 + (centreOf(b).y - from.y) ** 2 }))
    .sort((a, b) => a.d - b.d || a.b.id - b.b.id)[0]?.b
  return farm ? { x: farm.x, y: farm.y } : tile
}

/** Up to two workers for a building job: idle ones first, then gatherers, lowest id first. */
function pickBuilders(workers: readonly Unit[]): number[] {
  return [...workers.filter((u) => u.task.type === 'idle'), ...workers.filter((u) => u.task.type === 'gather')].slice(0, 2).map((u) => u.id)
}

/** The next build-order step: a building to start or a research to queue. */
type Step = { readonly building: BuildingKind } | { readonly research: ResearchId }

/** True if `entry` names a research rather than a building. */
function isResearch(entry: BuildingKind | ResearchId): entry is ResearchId {
  return (RESEARCH_IDS as readonly string[]).includes(entry)
}

/** True if any of `own` has research `id` in its queue. */
function isQueued(own: readonly Building[], id: ResearchId): boolean {
  return own.some((b) => b.queue.some((q) => 'research' in q && q.research === id))
}

/**
 * What `player` should take on next, or null: a house when it is within 2 of
 * its population cap and no house is going up, else the first build-order
 * entry it hasn't met. A building entry i is met when it owns as many
 * buildings of that kind, finished or not, as there are copies of the kind in
 * entries 0 to i. A research entry is met when it is done or queued. Entries
 * that need an age above `maxAge`, or advance past it, count as met.
 * Apart from that house, nothing new starts while one of its buildings is unfinished.
 */
function nextStep(world: World, player: number, own: readonly Building[], maxAge: Age): Step | null {
  const cap = populationCap(world, player)
  const houseGoingUp = own.some((b) => b.kind === 'house' && !isComplete(b))
  if (population(world, player) >= cap - 2 && cap < POPULATION_LIMIT && !houseGoingUp) return { building: 'house' }
  if (own.some((b) => !isComplete(b))) return null
  return firstUnmet(world, player, own, maxAge)
}

/** The first build-order entry `player` hasn't met (see `nextStep`), or null when all are met. */
function firstUnmet(world: World, player: number, own: readonly Building[], maxAge: Age): Step | null {
  return unmetSteps(world, player, own, maxAge)[0] ?? null
}

/** Every build-order entry `player` hasn't met (see `nextStep`), in order. */
function unmetSteps(world: World, player: number, own: readonly Building[], maxAge: Age): Step[] {
  const researched = world.players[player]?.researched ?? []
  const wanted = new Map<BuildingKind, number>()
  const steps: Step[] = []
  for (const entry of AI.buildOrder) {
    if (isResearch(entry)) {
      const r = researchStats(entry)
      if (r.age > maxAge || (r.advancesTo ?? 0) > maxAge || researched.includes(entry) || isQueued(own, entry)) continue
      steps.push({ research: entry })
      continue
    }
    if (buildingStats(entry).age > maxAge) continue
    wanted.set(entry, (wanted.get(entry) ?? 0) + 1)
    if (own.filter((b) => b.kind === entry).length < wanted.get(entry)!) steps.push({ building: entry })
  }
  return steps
}

/** A research order for `id` at the first of `own` that can take it now, or null when none can (it then waits). */
function researchCommand(world: World, player: number, own: readonly Building[], id: ResearchId): ResearchCommand | null {
  const at = own.find((b) => researchProblem(world, player, b.id, id) === null)
  return at ? { type: 'research', player, buildingId: at.id, research: id } : null
}

/**
 * What `opponent` is saving for: the cost of its next build-order step when
 * that step waits only on resources, else nothing. Its soldiers are trained
 * from what is left, so a research or building it can't yet pay for isn't
 * starved by training forever.
 */
export function savingFor(world: World, opponent: Opponent): Cost {
  const player = opponent.player
  const stock = world.players[player]?.stock
  if (!stock) return {}
  const own = world.buildings.filter((b) => b.owner === player)
  // The build order's own entries, even while a house is going up, and past cheap ones it can already pay for
  // (a farm that ran out is wanted again and again): otherwise it would never save up for a costly step.
  for (const next of unmetSteps(world, player, own, settingsOf(opponent.difficulty).maxAge)) {
    const cost = stepCost(world, player, own, next)
    if (cost === null) return {} // the next step waits on an age or a building, not on resources
    if (!canAfford(stock, cost)) return cost
  }
  return {}
}

/** What `step` costs if only resources stand in its way now, or null if it waits on something else. */
function stepCost(world: World, player: number, own: readonly Building[], step: Step): Cost | null {
  if ('building' in step) {
    const stats = buildingStats(step.building)
    return stats.age <= (world.players[player]?.age ?? 0) ? stats.cost : null
  }
  const ready = own.some((b) => {
    const problem = researchProblem(world, player, b.id, step.research)
    return problem === null || problem === 'cost' || problem === 'full'
  })
  return ready ? researchStats(step.research).cost : null
}

/** The resource a worker is gathering or carrying back, if any. */
function workingOn(u: Unit): ResourceKind | null {
  if (u.task.type === 'gather') return u.task.kind
  if (u.task.type === 'deliver') return u.carrying?.kind ?? null
  return null
}

/**
 * One economy decision for `opponent`: at most one train order, one build
 * order and one gather order per resource. Each order is paid out of a local
 * budget, so two orders in one decision never count on the same resources.
 */
export function economyCommands(world: World, opponent: Opponent): Command[] {
  const player = opponent.player
  let budget: Stock | undefined = world.players[player]?.stock
  if (!budget) return []
  const commands: Command[] = []
  const workers = world.units.filter((u) => u.owner === player && u.kind === 'worker')
  const own = world.buildings.filter((b) => b.owner === player)
  const tc = own.find((b) => b.kind === 'townCenter' && isComplete(b))
  const assigned = new Set<number>()

  if (tc) {
    const workerCost = statsOf('worker').cost
    if (workers.length < AI.workerTarget && tc.queue.length === 0 && canAfford(budget, workerCost) && population(world, player) < populationCap(world, player)) {
      commands.push({ type: 'train', player, buildingId: tc.id, kind: 'worker' })
      budget = spend(budget, workerCost)
    }
    // A building whose builders died or gave up would otherwise block the build order for good.
    const abandoned = own
      .filter((b) => !isComplete(b) && !workers.some((u) => u.task.type === 'build' && u.task.buildingId === b.id))
      .sort((a, b) => a.id - b.id)[0]
    const helpers = abandoned ? pickBuilders(workers) : []
    if (abandoned && helpers.length > 0) {
      commands.push({ type: 'construct', player, buildingId: abandoned.id, workerIds: helpers })
      for (const id of helpers) assigned.add(id)
    }
    const next = abandoned ? null : nextStep(world, player, own, settingsOf(opponent.difficulty).maxAge)
    const research = next && 'research' in next ? researchCommand(world, player, own, next.research) : null
    if (research && canAfford(budget, researchStats(research.research).cost)) {
      commands.push(research)
      budget = spend(budget, researchStats(research.research).cost)
    }
    const kind = next && 'building' in next ? next.building : null
    if (kind && canAfford(budget, buildingStats(kind).cost)) {
      const resource = NEAR_RESOURCE[kind]
      const near = (resource && nearestTile(world, TILE_OF[resource], centreOf(tc))) || centreOf(tc)
      const site = findSite(world, player, kind, near, AI.siteSearchRadius)
      const builders = pickBuilders(workers)
      if (site && builders.length > 0) {
        commands.push({ type: 'build', player, kind, x: site.x, y: site.y, workerIds: builders })
        for (const id of builders) assigned.add(id)
      }
    }
  }

  const idle = workers.filter((u) => u.task.type === 'idle' && !assigned.has(u.id))
  if (idle.length === 0) return commands
  const from = tc ? centreOf(tc) : { x: idle[0]!.x, y: idle[0]!.y }
  const targets = new Map(RESOURCE_KINDS.map((k) => [k, gatherTarget(world, player, k, from)] as const))
  const count = new Map<ResourceKind, number>(RESOURCE_KINDS.map((k) => [k, 0]))
  for (const u of workers) {
    const k = workingOn(u)
    if (k) count.set(k, count.get(k)! + 1)
  }
  const groups = new Map<ResourceKind, number[]>()
  for (const u of idle) {
    let pick: ResourceKind | null = null
    let most = -Infinity
    for (const k of Object.keys(AI.gatherShares) as ResourceKind[]) {
      if (!targets.get(k)) continue
      const deficit = (AI.gatherShares[k] * workers.length) / 100 - count.get(k)!
      if (deficit > most) {
        pick = k
        most = deficit
      }
    }
    if (!pick) break // nothing left to gather anywhere
    count.set(pick, count.get(pick)! + 1)
    groups.set(pick, [...(groups.get(pick) ?? []), u.id])
  }
  for (const [kind, workerIds] of groups) {
    const t = targets.get(kind)!
    commands.push({ type: 'gather', player, workerIds, x: t.x, y: t.y })
  }
  return commands
}
