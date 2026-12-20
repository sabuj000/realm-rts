/**
 * Pathfinding: how units find a route across the tile map.
 *
 * `findPath` is A* on the tile grid in 8 directions, using the same step rule
 * as terrain generation (`canStep`: no squeezing diagonally between two
 * obstacles). Every tie is broken by fixed rules, so the same request always
 * gives the same path, which keeps games reproducible.
 */
import { canStep, isWalkable, NEIGHBOURS, type Terrain, type TilePoint } from './terrain.ts'

/** Cost of one diagonal step; straight steps cost 1. */
const DIAGONAL_COST = Math.SQRT2

/** Octile distance: the exact cost of the shortest path on an empty 8-direction grid, so A* never overestimates. */
function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx)
  const dy = Math.abs(ay - by)
  return Math.max(dx, dy) + (DIAGONAL_COST - 1) * Math.min(dx, dy)
}

/** An entry in the A* open list. */
type OpenNode = { f: number; h: number; index: number }

/** True if `a` should be explored before `b`: lower f, then lower h (closer to the goal), then lower tile index. */
function before(a: OpenNode, b: OpenNode): boolean {
  if (a.f !== b.f) return a.f < b.f
  if (a.h !== b.h) return a.h < b.h
  return a.index < b.index
}

/** Minimal binary heap ordered by `before`; much faster than sorting an array on every step. */
class OpenList {
  private readonly items: OpenNode[] = []

  get size(): number {
    return this.items.length
  }

  push(node: OpenNode): void {
    const items = this.items
    items.push(node)
    let i = items.length - 1
    // Sift up: swap with the parent while this node should come first.
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!before(items[i]!, items[parent]!)) break
      ;[items[i], items[parent]] = [items[parent]!, items[i]!]
      i = parent
    }
  }

  pop(): OpenNode | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length === 0 || last === undefined) return top
    items[0] = last
    let i = 0
    // Sift down: swap with the child that should come first, until neither should.
    for (;;) {
      const left = 2 * i + 1
      const right = left + 1
      let best = i
      if (left < items.length && before(items[left]!, items[best]!)) best = left
      if (right < items.length && before(items[right]!, items[best]!)) best = right
      if (best === i) break
      ;[items[i], items[best]] = [items[best]!, items[i]!]
      i = best
    }
    return top
  }
}

/**
 * Finds the shortest route from `from` to `to`.
 * Returns the tiles to walk through, excluding `from` and ending at `to`;
 * `[]` if already there; `null` if `to` is blocked, off the map or unreachable.
 */
export function findPath(terrain: Terrain, from: TilePoint, to: TilePoint): TilePoint[] | null {
  if (!isWalkable(terrain, to.x, to.y)) return null
  return search(terrain, from, (x, y) => x === to.x && y === to.y, (x, y) => octile(x, y, to.x, to.y))
}

/** A rectangle of tiles: top-left corner and size. */
export type TileRect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** How many tiles (x, y) lies outside `rect` on each axis; 0 when within its span. */
function gapTo(rect: TileRect, x: number, y: number): [number, number] {
  return [Math.max(rect.x - x, 0, x - (rect.x + rect.w - 1)), Math.max(rect.y - y, 0, y - (rect.y + rect.h - 1))]
}

/**
 * Finds the shortest route to any walkable tile touching `rect` (diagonals
 * count): how workers walk up to a resource, a building site or a drop-off.
 * Returns `[]` if `from` already touches it, `null` if no touching tile is reachable.
 */
export function findPathToRect(terrain: Terrain, from: TilePoint, rect: TileRect): TilePoint[] | null {
  return search(
    terrain,
    from,
    (x, y) => {
      const [gx, gy] = gapTo(rect, x, y)
      return Math.max(gx, gy) === 1
    },
    (x, y) => {
      // Distance to the nearest touching tile: one less than the gap on each axis.
      const [gx, gy] = gapTo(rect, x, y)
      return octile(Math.max(gx - 1, 0), Math.max(gy - 1, 0), 0, 0)
    },
  )
}

/**
 * A* from `from` until a tile passes `isGoal`, guided by `estimate` (which
 * must never overestimate the remaining cost, or paths may not be shortest).
 */
function search(
  terrain: Terrain,
  from: TilePoint,
  isGoal: (x: number, y: number) => boolean,
  estimate: (x: number, y: number) => number,
): TilePoint[] | null {
  if (isGoal(from.x, from.y)) return []
  const { width } = terrain
  const size = terrain.width * terrain.height
  const cost = new Float64Array(size).fill(Infinity) // best known cost from `from`
  const cameFrom = new Int32Array(size).fill(-1)
  const closed = new Uint8Array(size)
  const start = from.y * width + from.x

  const open = new OpenList()
  cost[start] = 0
  const h0 = estimate(from.x, from.y)
  open.push({ f: h0, h: h0, index: start })

  while (open.size > 0) {
    const current = open.pop()!
    // The same tile can be queued more than once; only its first (cheapest) visit counts.
    if (closed[current.index]) continue
    const x = current.index % width
    const y = (current.index - x) / width
    if (isGoal(x, y)) return rebuild(cameFrom, current.index, start, width)
    closed[current.index] = 1

    for (const [dx, dy] of NEIGHBOURS) {
      if (!canStep(terrain, x, y, dx, dy)) continue
      const next = (y + dy) * width + (x + dx)
      if (closed[next]) continue
      const g = cost[current.index]! + (dx !== 0 && dy !== 0 ? DIAGONAL_COST : 1)
      if (g >= cost[next]!) continue
      cost[next] = g
      cameFrom[next] = current.index
      const h = estimate(x + dx, y + dy)
      open.push({ f: g + h, h, index: next })
    }
  }
  return null
}

/** Walks the `cameFrom` links back from the goal and returns the path in walking order. */
function rebuild(cameFrom: Int32Array, goal: number, start: number, width: number): TilePoint[] {
  const path: TilePoint[] = []
  for (let i = goal; i !== start; i = cameFrom[i]!) {
    path.push({ x: i % width, y: Math.floor(i / width) })
  }
  return path.reverse()
}

/**
 * Marks every tile a unit standing on `from` can walk to (including `from`),
 * as a 0/1 array indexed `y * width + x`. All zeros if `from` is blocked.
 */
export function reachableFrom(terrain: Terrain, from: TilePoint): Uint8Array {
  const { width } = terrain
  const reached = new Uint8Array(width * terrain.height)
  if (!isWalkable(terrain, from.x, from.y)) return reached
  reached[from.y * width + from.x] = 1
  const queue: TilePoint[] = [from]
  // An index into the queue instead of shift(), which is slow on large arrays.
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!
    for (const [dx, dy] of NEIGHBOURS) {
      if (!canStep(terrain, p.x, p.y, dx, dy)) continue
      const i = (p.y + dy) * width + (p.x + dx)
      if (reached[i]) continue
      reached[i] = 1
      queue.push({ x: p.x + dx, y: p.y + dy })
    }
  }
  return reached
}

/**
 * Finds the walkable tile reachable from `from` that is closest to `near` in a
 * straight line; ties go to the smaller y, then the smaller x. `near` may be
 * blocked or off the map. Returns `null` if `from` itself is blocked.
 */
export function nearestWalkable(terrain: Terrain, near: TilePoint, from: TilePoint): TilePoint | null {
  if (!isWalkable(terrain, from.x, from.y)) return null
  const reached = reachableFrom(terrain, from)
  let best: TilePoint = from
  let bestDistance = Infinity
  // Scanning in row order (y, then x) means a later tile at the same distance never wins: that is the tie rule.
  for (let y = 0; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      if (!reached[y * terrain.width + x]) continue
      const distance = Math.hypot(x - near.x, y - near.y)
      if (distance < bestDistance) {
        best = { x, y }
        bestDistance = distance
      }
    }
  }
  return best
}
