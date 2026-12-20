/**
 * Fixed-step loop: turns the real time between rendered frames into whole
 * simulation ticks.
 *
 * The renderer calls `advance` once per frame with the elapsed milliseconds.
 * Time is collected until it adds up to a full tick, so the game runs at the
 * same speed whatever the frame rate.
 */
import { TICK_MS } from './constants.ts'

/**
 * Most ticks run in one frame. When a browser tab is hidden and shown again
 * it reports a huge gap; running every missed tick would freeze the page and
 * fall further behind (the "spiral of death"), so the extra time is dropped.
 */
export const MAX_TICKS_PER_FRAME = 5

/** Sums of frame times such as 1000/60 drift in floating point; this much shortfall still counts as a full tick. */
const EPSILON_MS = 1e-6

/** Drives a tick callback from real elapsed time. */
export type FixedStepper = {
  /** Adds elapsed time, runs any whole ticks it completes, and returns how many ran. */
  advance(elapsedMs: number): number
  /** Fraction of the next tick already elapsed, in [0, 1); used to smooth drawing between ticks. */
  alpha(): number
}

/** Creates a stepper that calls `onTick` once per `tickMs` of elapsed time. */
export function createFixedStepper(onTick: () => void, tickMs: number = TICK_MS): FixedStepper {
  let accumulated = 0

  return {
    advance(elapsedMs) {
      // Negative, NaN or infinite times come from clock glitches; ignore them.
      if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 0
      accumulated += elapsedMs
      let ticks = 0
      while (accumulated + EPSILON_MS >= tickMs && ticks < MAX_TICKS_PER_FRAME) {
        accumulated = Math.max(0, accumulated - tickMs)
        onTick()
        ticks++
      }
      // Hit the cap: keep only the partial tick so the game doesn't try to catch up later.
      if (accumulated >= tickMs) accumulated %= tickMs
      return ticks
    },
    alpha: () => accumulated / tickMs,
  }
}
