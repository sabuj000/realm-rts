/**
 * A running game: holds the current world and advances it in real time.
 *
 * This is the only place where the pure simulation (`src/sim/`) meets wall-clock
 * time. The renderer calls `update` every frame and reads `world()` to draw.
 */
import type { Command } from '../sim/commands.ts'
import { createFixedStepper } from '../sim/loop.ts'
import { step, type World } from '../sim/world.ts'

/** A game in progress. */
export type Session = {
  /** The current world state. */
  world(): World
  /** The world one tick before `world()` (the same world before the first tick); drawing blends the two using `alpha()`. */
  previousWorld(): World
  /** Adds the milliseconds since the last frame, runs any whole ticks, and returns how many ran; none once a level is won or lost. */
  update(elapsedMs: number): number
  /** Fraction of the next tick already elapsed, in [0, 1), for smooth drawing. */
  alpha(): number
  /** Queues a player order; it is applied on the next tick that runs. */
  issue(command: Command): void
}

/** Starts a game from the world `start`. */
export function createSession(start: World): Session {
  let world = start
  let previous = world
  let pending: Command[] = []
  const stepper = createFixedStepper(() => {
    previous = world
    world = step(world, pending)
    pending = [] // each order is applied exactly once
  })
  return {
    world: () => world,
    previousWorld: () => previous,
    // The clock stops when a level ends, so the result screen shows the map as it was.
    update: (elapsedMs) => (world.mission && world.mission.outcome !== 'playing' ? 0 : stepper.advance(elapsedMs)),
    alpha: () => stepper.alpha(),
    issue: (command) => {
      pending.push(command)
    },
  }
}
