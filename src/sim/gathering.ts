/**
 * Gathering: workers collect resources from tiles and farms and carry them to
 * drop-off buildings.
 *
 * A tile's remaining amount is its full amount minus its entry in
 * `World.taken`; an empty tile turns to grass. A farm keeps its own `food`
 * count and is removed when it reaches 0. Each tick, gatherers are handled one
 * at a time in id order, so two workers on one tile can never take more than
 * it holds, and results never depend on chance.
 */
import { buildingStats, distanceSqToRect, footprint, isBeside, isComplete, type Building } from './buildings.ts'
import type { ConstructCommand, GatherCommand } from './commands.ts'
import { add, fullAmount, resourceOfTile, type ResourceKind, type Stock } from './economy.ts'
import { findPathToRect, reachableFrom, type TileRect } from './pathfinding.ts'
import { isWalkable, Tile, type Terrain, type TilePoint } from './terrain.ts'
import { tileOf, type GatherTask, type Unit } from './units.ts'
import { gatherPercentBonus, unitStatsFor } from './upgrades.ts'
import type { World } from './world.ts'

/** How far, in tiles, a worker looks for more of a resource when its target runs out. */
const SEARCH_RANGE = 8

/**
 * The parts of the world that gathering changes, worked on in place during
 * one tick. Terrain and `taken` are copied the first time they change, so a
 * tick with no depletion keeps the old ones.
 */
type Work = {
  terrain: Terrain
  terrainCopied: boolean
  taken: Map<number, number>
  takenCopied: boolean
  buildings: Building[]
  stocks: Stock[]
  /** Each player's running total of deliveries. */
  gathered: Stock[]
  /** Each player's delivery value in percent, from `PlayerState.gatherPercent`. */
  gatherPercents: number[]
  /** The players, for their upgrades. */
  players: World['players']
}

/** True if `b` is a finished farm of `owner` with food left. */
function isOpenFarm(b: Building, owner: number): boolean {
  return b.kind === 'farm' && b.owner === owner && isComplete(b) && (b.food ?? 0) > 0
}

/** The open farm of `owner` covering `p`, if any. */
function farmAt(buildings: readonly Building[], owner: number, p: TilePoint): Building | undefined {
  return buildings.find((b) => {
    if (!isOpenFarm(b, owner)) return false
    const r = footprint(b)
    return p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h
  })
}

/** The rectangle to stand beside to gather from `task`'s target, or null if it has run out. */
function sourceRect(terrain: Terrain, buildings: readonly Building[], owner: number, task: GatherTask): TileRect | null {
  if (task.fromFarm) {
    const farm = farmAt(buildings, owner, task.target)
    return farm ? footprint(farm) : null
  }
  const tile = terrain.tiles[task.target.y * terrain.width + task.target.x]!
  return resourceOfTile(tile) === task.kind ? { x: task.target.x, y: task.target.y, w: 1, h: 1 } : null
}

/** True if some walkable tile beside `rect` is marked in `reach`. */
function reachableBeside(terrain: Terrain, reach: Uint8Array, rect: TileRect): boolean {
  for (let y = rect.y - 1; y <= rect.y + rect.h; y++) {
    for (let x = rect.x - 1; x <= rect.x + rect.w; x++) {
      if (isWalkable(terrain, x, y) && reach[y * terrain.width + x]) return true
    }
  }
  return false
}

/**
 * The nearest source like `task`'s within `SEARCH_RANGE` of `near` that a
 * worker on `from` can walk up to: a tile of the same resource, or another of
 * the owner's farms. Ties go to the lower row, then the lower column (for
 * farms, the lower id).
 */
function findSource(
  terrain: Terrain,
  buildings: readonly Building[],
  owner: number,
  kind: ResourceKind,
  fromFarm: boolean,
  near: TilePoint,
  from: TilePoint,
): { target: TilePoint; rect: TileRect } | null {
  const candidates: { target: TilePoint; rect: TileRect; d: number }[] = []
  if (fromFarm) {
    for (const b of buildings) {
      if (!isOpenFarm(b, owner)) continue
      const rect = footprint(b)
      const d = distanceSqToRect(rect, near.x + 0.5, near.y + 0.5)
      if (d <= SEARCH_RANGE * SEARCH_RANGE) candidates.push({ target: { x: b.x, y: b.y }, rect, d })
    }
  } else {
    for (let dy = -SEARCH_RANGE; dy <= SEARCH_RANGE; dy++) {
      for (let dx = -SEARCH_RANGE; dx <= SEARCH_RANGE; dx++) {
        const x = near.x + dx
        const y = near.y + dy
        const d = dx * dx + dy * dy
        if (d > SEARCH_RANGE * SEARCH_RANGE || x < 0 || y < 0 || x >= terrain.width || y >= terrain.height) continue
        if (resourceOfTile(terrain.tiles[y * terrain.width + x]!) === kind) candidates.push({ target: { x, y }, rect: { x, y, w: 1, h: 1 }, d })
      }
    }
  }
  if (candidates.length === 0) return null
  // Scanning rows in order and sorting stably keeps the row, then column, tie-break.
  candidates.sort((a, b) => a.d - b.d)
  // One flood fill answers reachability for every candidate, instead of one failed search each.
  const reach = reachableFrom(terrain, from)
  return candidates.find((c) => reachableBeside(terrain, reach, c.rect)) ?? null
}

/** Sends `u` toward its gather target, picking a new one if the target has run out or can't be reached. */
function headToResource(work: Work, u: Unit, task: GatherTask): Unit {
  const at = tileOf(u)
  const rect = sourceRect(work.terrain, work.buildings, u.owner, task)
  let target = task.target
  let path = rect ? findPathToRect(work.terrain, at, rect) : null
  if (!path) {
    const found = findSource(work.terrain, work.buildings, u.owner, task.kind, task.fromFarm, task.target, at)
    if (!found) return { ...u, path: [], task: { type: 'idle' } }
    target = found.target
    path = findPathToRect(work.terrain, at, found.rect) ?? []
  }
  return { ...u, path, task: { ...task, target, phase: path.length === 0 ? 'working' : 'toResource', timer: 0 } }
}

/** The owner's finished buildings that accept `kind`, nearest to `u` first (ties to the lower id). */
function dropOffsFor(buildings: readonly Building[], u: Unit, kind: ResourceKind): Building[] {
  return buildings
    .filter((b) => b.owner === u.owner && isComplete(b) && buildingStats(b.kind).dropOff.includes(kind))
    .map((b) => ({ b, d: distanceSqToRect(footprint(b), u.x, u.y) }))
    .sort((a, b) => a.d - b.d || a.b.id - b.b.id)
    .map(({ b }) => b)
}

/** Adds `u`'s load, scaled by its owner's gathering rate, to its owner's stock and empties its hands. */
function deliver(work: Work, u: Unit): Unit {
  if (!u.carrying) return u
  const amount = Math.floor((u.carrying.amount * (work.gatherPercents[u.owner] ?? 100)) / 100)
  work.stocks[u.owner] = add(work.stocks[u.owner]!, u.carrying.kind, amount)
  work.gathered[u.owner] = add(work.gathered[u.owner]!, u.carrying.kind, amount)
  return { ...u, carrying: null }
}

/**
 * Takes `u`'s load to a drop-off: delivers it at once if `u` stands beside
 * one, else walks to the nearest one it can reach. With none, `u` goes idle
 * and keeps its load.
 */
function headToDropOff(work: Work, u: Unit, task: GatherTask): Unit {
  const kind = u.carrying!.kind
  const at = tileOf(u)
  const options = dropOffsFor(work.buildings, u, kind)
  if (options.some((b) => isBeside(footprint(b), at))) return headToResource(work, deliver(work, u), task)
  // A failed search scans the worker's whole region, so rule out walled-off drop-offs with one flood fill first.
  const reach = options.length > 1 ? reachableFrom(work.terrain, at) : null
  for (const b of options) {
    if (reach && !reachableBeside(work.terrain, reach, footprint(b))) continue
    const path = findPathToRect(work.terrain, at, footprint(b))
    if (path) return { ...u, path, task: { ...task, phase: 'toDropOff', timer: 0 } }
  }
  return { ...u, path: [], task: { type: 'idle' } }
}

/** Takes 1 from `task`'s target, turning an emptied tile to grass and removing an emptied farm. */
function takeOne(work: Work, owner: number, task: GatherTask): void {
  const { width } = work.terrain
  if (task.fromFarm) {
    const farm = farmAt(work.buildings, owner, task.target)!
    const food = (farm.food ?? 0) - 1
    if (food > 0) {
      work.buildings = work.buildings.map((b) => (b.id === farm.id ? { ...farm, food } : b))
      return
    }
    work.buildings = work.buildings.filter((b) => b.id !== farm.id)
    const rect = footprint(farm)
    const tiles = writableTiles(work)
    for (let y = rect.y; y < rect.y + rect.h; y++) tiles.fill(Tile.Grass, y * width + rect.x, y * width + rect.x + rect.w)
    return
  }
  const index = task.target.y * width + task.target.x
  if (!work.takenCopied) {
    work.taken = new Map(work.taken)
    work.takenCopied = true
  }
  const taken = (work.taken.get(index) ?? 0) + 1
  if (taken < fullAmount(work.terrain.tiles[index]!)) {
    work.taken.set(index, taken)
    return
  }
  work.taken.delete(index)
  writableTiles(work)[index] = Tile.Grass
}

/** The terrain's tiles, copied first if this tick hasn't copied them yet. */
function writableTiles(work: Work): Uint8Array {
  if (!work.terrainCopied) {
    work.terrain = { ...work.terrain, tiles: work.terrain.tiles.slice() }
    work.terrainCopied = true
  }
  return work.terrain.tiles
}

/** One tick of work for a gatherer that has stopped walking. */
function gatherTick(work: Work, u: Unit, task: GatherTask): Unit {
  if (task.phase === 'toResource') return headToResource(work, u, task)
  if (task.phase === 'toDropOff') return u.carrying ? headToDropOff(work, u, task) : headToResource(work, u, task)

  const rect = sourceRect(work.terrain, work.buildings, u.owner, task)
  if (!rect || !isBeside(rect, tileOf(u))) return headToResource(work, u, task)
  // Only workers get gather tasks, and every worker has these stats.
  const owner = work.players[u.owner]
  const stats = unitStatsFor(owner, u.kind)
  const carry = stats.carry!
  // Counted in hundredths of a tick, keeping the remainder, so a 25% faster gatherer is exactly 25% faster.
  const need = stats.gatherTicks! * 100
  const progress = task.timer + 100 + gatherPercentBonus(owner, task.kind)
  if (progress < need) return { ...u, task: { ...task, timer: progress } }
  takeOne(work, u.owner, task)
  // A load of a different resource is dropped, so a worker only ever carries one kind.
  const amount = (u.carrying?.kind === task.kind ? u.carrying.amount : 0) + 1
  const loaded: Unit = { ...u, carrying: { kind: task.kind, amount }, task: { ...task, timer: progress - need } }
  return amount >= carry ? headToDropOff(work, loaded, task) : loaded
}

/** One tick of work for a worker taking its load to a building it was sent to. */
function deliverTick(work: Work, u: Unit, buildingId: number): Unit {
  const b = work.buildings.find((b) => b.id === buildingId)
  const kind = u.carrying?.kind
  if (!b || !kind || !dropOffsFor([b], u, kind).length) return { ...u, task: { type: 'idle' } }
  const at = tileOf(u)
  if (isBeside(footprint(b), at)) return { ...deliver(work, u), task: { type: 'idle' } }
  const path = findPathToRect(work.terrain, at, footprint(b))
  return path ? { ...u, path } : { ...u, task: { type: 'idle' } }
}

/** One tick of gathering and delivering for every worker that has stopped walking. */
export function advanceGathering(world: World): World {
  if (!world.units.some((u) => (u.task.type === 'gather' && u.path.length === 0) || u.task.type === 'deliver')) return world
  const work: Work = {
    terrain: world.terrain,
    terrainCopied: false,
    taken: world.taken as Map<number, number>, // copied before the first write
    takenCopied: false,
    buildings: world.buildings.slice(),
    stocks: world.players.map((p) => p.stock),
    gathered: world.players.map((p) => p.gathered),
    gatherPercents: world.players.map((p) => p.gatherPercent),
    players: world.players,
  }
  const units = world.units.map((u) => {
    // Walking to deliver at a building that is gone: stop now, keeping the load.
    const task = u.task
    if (task.type === 'deliver' && !work.buildings.some((b) => b.id === task.buildingId)) {
      return { ...u, path: [], task: { type: 'idle' as const } }
    }
    if (u.path.length > 0) return u
    if (u.task.type === 'gather') return gatherTick(work, u, u.task)
    if (u.task.type === 'deliver') return deliverTick(work, u, u.task.buildingId)
    return u
  })
  return {
    ...world,
    units,
    terrain: work.terrain,
    taken: work.taken,
    buildings: work.buildings,
    players: world.players.map((p, i) => (p.stock === work.stocks[i] ? p : { ...p, stock: work.stocks[i]!, gathered: work.gathered[i]! })),
  }
}

/** Applies a gather order: each listed worker heads for the clicked source, or the nearest like it it can reach. */
export function applyGather(world: World, command: GatherCommand): World {
  const p = { x: Math.floor(command.x), y: Math.floor(command.y) }
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.y < 0 || p.x >= world.mapWidth || p.y >= world.mapHeight) return world
  const fromFarm = farmAt(world.buildings, command.player, p) !== undefined
  const kind = fromFarm ? 'food' : resourceOfTile(world.terrain.tiles[p.y * world.mapWidth + p.x]!)
  if (!kind) return world
  const ids = new Set(command.workerIds)
  let changed = false
  const units = world.units.map((u) => {
    if (!ids.has(u.id) || u.owner !== command.player || u.kind !== 'worker') return u
    const at = tileOf(u)
    const found = findSource(world.terrain, world.buildings, u.owner, kind, fromFarm, p, at)
    if (!found) return u
    changed = true
    const path = findPathToRect(world.terrain, at, found.rect) ?? []
    const task: GatherTask = { type: 'gather', kind, fromFarm, target: found.target, phase: path.length === 0 ? 'working' : 'toResource', timer: 0 }
    return { ...u, path, task }
  })
  return changed ? { ...world, units } : world
}

/** Applies an order to take loads to a finished drop-off; workers carrying nothing it accepts ignore it. */
export function applyDeliver(world: World, command: ConstructCommand): World {
  const b = world.buildings.find((b) => b.id === command.buildingId)
  if (!b || b.owner !== command.player) return world
  const ids = new Set(command.workerIds)
  let changed = false
  const units = world.units.map((u) => {
    if (!ids.has(u.id) || u.owner !== command.player || !u.carrying || !buildingStats(b.kind).dropOff.includes(u.carrying.kind)) return u
    const path = findPathToRect(world.terrain, tileOf(u), footprint(b))
    if (!path) return u
    changed = true
    return { ...u, path, task: { type: 'deliver' as const, buildingId: b.id } }
  })
  return changed ? { ...world, units } : world
}
