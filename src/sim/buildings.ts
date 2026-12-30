/**
 * Buildings: where they may be placed, how workers build them, and the
 * population they allow.
 *
 * A building blocks its tiles (`Tile.Building`) from the moment it is placed,
 * so pathfinding avoids it with no special case. Its position is its top-left
 * tile. Construction is counted in worker-ticks: each worker next to the
 * building adds 1 to `progress` per tick until it reaches `buildTicks`.
 */
import data from '../data/buildings.json' with { type: 'json' }
import type { BuildCommand, CancelTrainCommand, ConstructCommand, TrainCommand } from './commands.ts'
import { canAfford, refund, spend, type Cost, type ResourceKind } from './economy.ts'
import { findPathToRect, type TileRect } from './pathfinding.ts'
import { isWalkable, PLAYER_START, Tile, type Terrain, type TilePoint } from './terrain.ts'
import { researchStats, type Age, type ResearchId } from './research.ts'
import { statsOf, type Unit, type UnitKind } from './units.ts'
import type { World } from './world.ts'

/** Building types. */
export type BuildingKind = keyof typeof data.buildings

/** One building on the map, finished or not. */
export type Building = {
  readonly id: number
  /** Player number; 0 is the human player. */
  readonly owner: number
  readonly kind: BuildingKind
  /** Top-left tile. */
  readonly x: number
  readonly y: number
  /** Worker-ticks of construction done, from 0 to the kind's `buildTicks`. */
  readonly progress: number
  /** Food left in a farm; absent for other kinds. */
  readonly food?: number
  /** Units waiting to be trained, in order; the first one is in training. */
  readonly queue: readonly QueueItem[]
  /** Hit points left; the building is destroyed at 0. */
  readonly hp: number
  /** Towers only: ticks until it may strike again; absent until it first strikes. */
  readonly cooldown?: number
}

/** One unit in a building's queue. */
export type UnitItem = {
  readonly kind: UnitKind
  /** Ticks of training left; counts down only while the owner is below the population cap. */
  readonly ticksLeft: number
}

/** One research in a building's queue. */
export type ResearchItem = {
  readonly research: ResearchId
  /** Ticks of research left. Research needs no population room or space: behind a unit that is held up, it counts down anyway. */
  readonly ticksLeft: number
}

/** One entry in a building's queue: a unit to train or a research; tell them apart with `'research' in item`. */
export type QueueItem = UnitItem | ResearchItem

/** Stats for a building type, from `src/data/buildings.json`. */
export type BuildingStats = {
  /** The age a player must have reached to place it. */
  readonly age: Age
  /** Side length in tiles; every building is square. */
  readonly size: number
  readonly cost: Cost
  readonly buildTicks: number
  /** Population the completed building adds to its owner's cap. */
  readonly population: number
  /** Resources workers may drop off here once it is complete. */
  readonly dropOff: readonly ResourceKind[]
  /** Food a new building of this kind holds (farms). */
  readonly food: number
  /** Unit types it can train once complete. */
  readonly trains: readonly UnitKind[]
  readonly hp: number
  /** Taken off every strike it receives. */
  readonly armor: number
  /** False for buildings players can't place (the town center, the raider camp). */
  readonly buildable: boolean
  /** How far its owner's side sees around it, in tiles; a tower also notices enemies this far away. */
  readonly sight: number
  /** Towers only: damage per strike, reach in tiles, and ticks between strikes. */
  readonly attack?: number
  readonly range?: number
  readonly attackTicks?: number
}

/** Stats for a building type. */
export function buildingStats(kind: BuildingKind): BuildingStats {
  return data.buildings[kind] as BuildingStats
}

/** The most units one building's training queue may hold. */
export const QUEUE_LIMIT: number = data.queueLimit

/** The most population any player can have, however many houses they build. */
export const POPULATION_LIMIT: number = data.populationLimit

/** Why a building can't go somewhere: see `placementProblem`. */
export type PlacementProblem = 'age' | 'cost' | 'blocked' | 'unit' | 'outside'

/** True once construction is finished. */
export function isComplete(b: Building): boolean {
  return b.progress >= buildingStats(b.kind).buildTicks
}

/** The tiles a building covers. */
export function footprint(b: { readonly kind: BuildingKind; readonly x: number; readonly y: number }): TileRect {
  const size = buildingStats(b.kind).size
  return { x: b.x, y: b.y, w: size, h: size }
}

/**
 * The buildings at the start, ids from `firstId`: the player's complete town
 * center above the row of starting workers, and, when the map has an enemy
 * corner, player 1's town center in the same place relative to it.
 */
export function startingBuildings(firstId: number, enemy: TilePoint | null): Building[] {
  const complete = (id: number, owner: number, kind: BuildingKind, start: TilePoint): Building => ({
    id, owner, kind, x: start.x - 1, y: start.y - 4, progress: buildingStats(kind).buildTicks, queue: [], hp: buildingStats(kind).hp,
  })
  const result = [complete(firstId, 0, 'townCenter', PLAYER_START)]
  if (enemy) result.push(complete(firstId + 1, 1, 'townCenter', enemy))
  return result
}

/** A copy of `terrain` with every tile of `rect` set to `Tile.Building`. */
export function withBuildingTiles(terrain: Terrain, rect: TileRect): Terrain {
  const tiles = terrain.tiles.slice()
  for (let y = rect.y; y < rect.y + rect.h; y++) tiles.fill(Tile.Building, y * terrain.width + rect.x, y * terrain.width + rect.x + rect.w)
  return { ...terrain, tiles }
}

/**
 * Why `player` can't place a `kind` building with its top-left tile at (x, y),
 * or `null` if they can. Checked in this order: the kind can't be placed by
 * players at all ('blocked'); the player can't afford it;
 * part of it is off the map; a tile is not open grass; a unit stands on it.
 */
export function placementProblem(world: World, player: number, kind: BuildingKind, x: number, y: number): PlacementProblem | null {
  if (!buildingStats(kind).buildable) return 'blocked'
  const owner = world.players[player]
  // The age first, so a locked building says why even when the player is also short of resources.
  if (owner && owner.age < buildingStats(kind).age) return 'age'
  if (!owner || !canAfford(owner.stock, buildingStats(kind).cost)) return 'cost'
  const rect = footprint({ kind, x, y })
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + rect.w > world.mapWidth || y + rect.h > world.mapHeight) {
    return 'outside'
  }
  for (let ty = y; ty < y + rect.h; ty++) {
    for (let tx = x; tx < x + rect.w; tx++) if (world.terrain.tiles[ty * world.mapWidth + tx] !== Tile.Grass) return 'blocked'
  }
  for (const u of world.units) {
    if (touches(rect, { x: Math.floor(u.x), y: Math.floor(u.y) }, 0)) return 'unit'
  }
  return null
}

/** True if `p` is within `margin` tiles of `rect` (diagonals count); margin 0 means inside it. */
function touches(rect: TileRect, p: TilePoint, margin: number): boolean {
  return p.x >= rect.x - margin && p.x < rect.x + rect.w + margin && p.y >= rect.y - margin && p.y < rect.y + rect.h + margin
}

/** Squared distance from the point (px, py), in tiles, to the nearest point of `rect`; 0 inside it. */
export function distanceSqToRect(rect: TileRect, px: number, py: number): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.w))
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.h))
  return dx * dx + dy * dy
}

/** True if a unit standing on `p` can build or use a building covering `rect`. */
export function isBeside(rect: TileRect, p: TilePoint): boolean {
  return touches(rect, p, 1) && !touches(rect, p, 0)
}

/**
 * Sends the player's listed workers to build `b`: each gets the build task and
 * a path to a tile beside it. Workers that can't reach it, or that aren't the
 * player's, are left as they were.
 */
function sendBuilders(units: readonly Unit[], terrain: Terrain, player: number, workerIds: readonly number[], b: Building): readonly Unit[] {
  const ids = new Set(workerIds)
  const rect = footprint(b)
  return units.map((u) => {
    if (!ids.has(u.id) || u.owner !== player || u.kind !== 'worker') return u
    const path = findPathToRect(terrain, { x: Math.floor(u.x), y: Math.floor(u.y) }, rect)
    return path ? { ...u, path, task: { type: 'build', buildingId: b.id } } : u
  })
}

/** Applies a build order: places the building if `placementProblem` allows it, then sends the workers. */
export function applyBuild(world: World, command: BuildCommand): World {
  const { player, kind, x, y } = command
  // `hasOwn`, not `in`: a replayed or hand-written order could name 'toString' or '__proto__'.
  if (!Object.hasOwn(data.buildings, kind) || placementProblem(world, player, kind, x, y) !== null) return world
  const stats = buildingStats(kind)
  const b: Building = { id: world.nextId, owner: player, kind, x, y, progress: 0, ...(stats.food > 0 ? { food: stats.food } : {}), queue: [], hp: stats.hp }
  const terrain = withBuildingTiles(world.terrain, footprint(b))
  return {
    ...world,
    terrain,
    players: world.players.map((p, i) => (i === player ? { ...p, stock: spend(p.stock, stats.cost) } : p)),
    buildings: [...world.buildings, b], // ids only grow, so appending keeps the list sorted
    nextId: world.nextId + 1,
    units: sendBuilders(world.units, terrain, player, command.workerIds, b),
  }
}

/** Applies an order to help build one of the player's unfinished buildings. */
export function applyConstruct(world: World, command: ConstructCommand): World {
  const b = world.buildings.find((b) => b.id === command.buildingId)
  if (!b || b.owner !== command.player || isComplete(b)) return world
  return { ...world, units: sendBuilders(world.units, world.terrain, command.player, command.workerIds, b) }
}

/**
 * One tick of construction. Builders are handled in id order; each one beside
 * its building adds 1 to its progress, never past `buildTicks`. A builder
 * whose building is finished or gone goes idle; one that has stopped walking
 * but isn't beside it (its path was changed around a new building) looks for
 * a new path, and goes idle if there is none. A player who used the
 * `quick-hands` cheat has every unfinished building finished first.
 */
export function advanceConstruction(start: World): World {
  const world = finishAtOnce(start)
  if (!world.units.some((u) => u.task.type === 'build')) return world
  const buildings = new Map(world.buildings.map((b) => [b.id, b]))
  let changed = false
  const finished: Building[] = []
  const units = world.units.map((u): Unit => {
    if (u.task.type !== 'build') return u
    const b = buildings.get(u.task.buildingId)
    // A site destroyed or finished while builders walk to it stops them at once.
    if (!b || isComplete(b)) return { ...u, path: [], task: { type: 'idle' } }
    if (u.path.length > 0) return u
    const rect = footprint(b)
    const at = { x: Math.floor(u.x), y: Math.floor(u.y) }
    if (!isBeside(rect, at)) {
      const path = findPathToRect(world.terrain, at, rect)
      return path && path.length > 0 ? { ...u, path } : { ...u, task: { type: 'idle' } }
    }
    const done = { ...b, progress: b.progress + 1 }
    buildings.set(b.id, done)
    changed = true
    if (!isComplete(done)) return u
    finished.push(done)
    return { ...u, task: { type: 'idle' } }
  })
  if (!changed) return { ...world, units }
  return { ...world, players: withBuilt(world.players, finished), units, buildings: world.buildings.map((b) => buildings.get(b.id)!) }
}

/** `world` with every unfinished building of a `quick-hands` player complete; the same world when there are none. */
function finishAtOnce(world: World): World {
  const quick = world.players.map((p) => p.cheats.includes('quick-hands'))
  if (!quick.includes(true)) return world
  const finished: Building[] = []
  const buildings = world.buildings.map((b) => {
    if (!quick[b.owner] || isComplete(b)) return b
    const done = { ...b, progress: buildingStats(b.kind).buildTicks }
    finished.push(done)
    return done
  })
  return finished.length === 0 ? world : { ...world, buildings, players: withBuilt(world.players, finished) }
}

/** The players with `finished` buildings added to their `built` counts. */
function withBuilt(players: World['players'], finished: readonly Building[]): World['players'] {
  if (finished.length === 0) return players
  return players.map((p, i) => {
    let built = p.built
    for (const b of finished) if (b.owner === i) built = { ...built, [b.kind]: (built[b.kind] ?? 0) + 1 }
    return built === p.built ? p : { ...p, built }
  })
}

/** The most units `player` may have: the population of their completed buildings, up to the game's limit. */
export function populationCap(world: World, player: number): number {
  let sum = 0
  for (const b of world.buildings) if (b.owner === player && isComplete(b)) sum += buildingStats(b.kind).population
  return Math.min(data.populationLimit, sum)
}

/** How many units `player` has. */
export function population(world: World, player: number): number {
  let n = 0
  for (const u of world.units) if (u.owner === player) n++
  return n
}

/** Applies a train order: queues the unit and pays for it, if the building can train it now. */
export function applyTrain(world: World, command: TrainCommand): World {
  const b = world.buildings.find((b) => b.id === command.buildingId)
  const owner = world.players[command.player]
  if (!b || !owner || b.owner !== command.player || !isComplete(b)) return world
  if (!buildingStats(b.kind).trains.includes(command.kind) || b.queue.length >= QUEUE_LIMIT) return world
  const stats = statsOf(command.kind)
  if (owner.age < stats.age) return world
  if (!canAfford(owner.stock, stats.cost)) return world
  const queued: Building = { ...b, queue: [...b.queue, { kind: command.kind, ticksLeft: stats.trainTicks }] }
  return {
    ...world,
    players: world.players.map((p, i) => (i === command.player ? { ...p, stock: spend(p.stock, stats.cost) } : p)),
    buildings: world.buildings.map((x) => (x.id === b.id ? queued : x)),
  }
}

/** Applies a cancel order: removes one queued unit or research and refunds its full cost. */
export function applyCancelTrain(world: World, command: CancelTrainCommand): World {
  const b = world.buildings.find((b) => b.id === command.buildingId)
  const item = b?.queue[command.index]
  if (!b || !item || b.owner !== command.player) return world
  const cost = 'research' in item ? researchStats(item.research).cost : statsOf(item.kind).cost
  const rest: Building = { ...b, queue: b.queue.filter((_, i) => i !== command.index) }
  return {
    ...world,
    players: world.players.map((p, i) => (i === command.player ? { ...p, stock: refund(p.stock, cost) } : p)),
    buildings: world.buildings.map((x) => (x.id === b.id ? rest : x)),
  }
}

/**
 * Where a unit trained at `b` appears: the walkable tile beside it with no
 * unit on it that is nearest its bottom-centre (ties to the lower row, then
 * column), or null if every such tile is taken.
 */
export function spawnTile(terrain: Terrain, units: readonly Unit[], b: Building): TilePoint | null {
  const rect = footprint(b)
  const occupied = new Set(units.map((u) => Math.floor(u.y) * terrain.width + Math.floor(u.x)))
  // Doubled coordinates keep the bottom-centre, and every distance, in whole numbers.
  const cx = 2 * rect.x + rect.w
  const cy = 2 * (rect.y + rect.h)
  let best: TilePoint | null = null
  let bestD = Infinity
  for (let y = rect.y - 1; y <= rect.y + rect.h; y++) {
    for (let x = rect.x - 1; x <= rect.x + rect.w; x++) {
      if (!isBeside(rect, { x, y }) || !isWalkable(terrain, x, y) || occupied.has(y * terrain.width + x)) continue
      const d = (2 * x + 1 - cx) ** 2 + (2 * y + 1 - cy) ** 2
      // Rows and columns are scanned in increasing order, so a strict `<` keeps the tie-break.
      if (d < bestD) {
        best = { x, y }
        bestD = d
      }
    }
  }
  return best
}

/**
 * One tick of training. In id order, each building's first queued unit counts
 * down while its owner is below the population cap; at 0 the unit appears
 * beside the building, or waits there at 0 until a tile is free.
 */
export function advanceTraining(world: World): World {
  if (!world.buildings.some((b) => b.queue.length > 0)) return world
  let units = world.units
  let nextId = world.nextId
  let players = world.players
  const caps = new Map<number, number>()
  /** One tick of the research at `index` in `b`'s queue; a finished one leaves the queue and is applied to its owner. */
  const research = (b: Building, index: number): Building => {
    const item = b.queue[index] as ResearchItem
    if (item.ticksLeft > 1) return { ...b, queue: b.queue.map((q, i) => (i === index ? { ...item, ticksLeft: item.ticksLeft - 1 } : q)) }
    const done = researchStats(item.research)
    players = players.map((p, i) => (i === b.owner ? { ...p, researched: [...p.researched, item.research], age: done.advancesTo ?? p.age } : p))
    return { ...b, queue: b.queue.filter((_, i) => i !== index) }
  }
  /** `b` with its head unit held up: research needs no room or space, so the first research behind it moves on instead. */
  const held = (b: Building): Building => {
    const index = b.queue.findIndex((q) => 'research' in q)
    return index < 0 ? b : research(b, index)
  }
  const buildings = world.buildings.map((b) => {
    const first = b.queue[0]
    if (!first) return b
    if ('research' in first) return research(b, 0)
    const counts = { ...world, units }
    if (!caps.has(b.owner)) caps.set(b.owner, populationCap(world, b.owner))
    if (population(counts, b.owner) >= caps.get(b.owner)!) return held(b)
    const ticksLeft = Math.max(0, first.ticksLeft - 1)
    if (ticksLeft > 0) return { ...b, queue: [{ ...first, ticksLeft }, ...b.queue.slice(1)] }
    const tile = spawnTile(world.terrain, units, b)
    if (!tile) return held(first.ticksLeft === 0 ? b : { ...b, queue: [{ ...first, ticksLeft: 0 }, ...b.queue.slice(1)] })
    const unit: Unit = {
      id: nextId++, owner: b.owner, kind: first.kind, x: tile.x + 0.5, y: tile.y + 0.5, path: [], task: { type: 'idle' }, carrying: null, hp: statsOf(first.kind).hp,
    }
    units = [...units, unit] // new ids are the largest, so appending keeps units sorted
    players = players.map((p, i) => (i === b.owner ? { ...p, trained: { ...p.trained, [first.kind]: (p.trained[first.kind] ?? 0) + 1 } } : p))
    return { ...b, queue: b.queue.slice(1) }
  })
  return { ...world, units, buildings, nextId, players }
}
