/**
 * A running game: holds the current world and advances it in real time.
 *
 * This is the only place where the pure simulation (`src/sim/`) meets wall-clock
 * time. The renderer calls `update` every frame and reads `world()` to draw.
 */
import { createFixedStepper } from '../sim/loop.ts'
import { createWorld, step, type World, type WorldConfig } from '../sim/world.ts'

/** A game in progress. */
export type Session = {
  /** The current world state. */
  world(): World
  /** Adds the milliseconds since the last frame, runs any whole ticks, and returns how many ran. */
  update(elapsedMs: number): number
  /** Fraction of the next tick already elapsed, in [0, 1), for smooth drawing. */
  alpha(): number
}

/** Starts a new game from `config`. */
export function createSession(config: WorldConfig): Session {
  let world = createWorld(config)
  const stepper = createFixedStepper(() => {
    world = step(world)
  })
  return {
    world: () => world,
    update: (elapsedMs) => stepper.advance(elapsedMs),
    alpha: () => stepper.alpha(),
  }
}
