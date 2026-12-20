// Tests for the fixed-step loop that turns real elapsed time into simulation ticks.
import { describe, it, expect } from 'vitest'
import { createFixedStepper, MAX_TICKS_PER_FRAME } from '../../src/sim/loop.ts'

/** Creates a 50 ms stepper that counts how many ticks it ran. */
const make = () => {
  let ticks = 0
  const stepper = createFixedStepper(() => { ticks++ }, 50)
  return { stepper, count: () => ticks }
}

describe('fixed stepper', () => {
  it('runs one tick per 50 ms', () => {
    const { stepper, count } = make()
    expect(stepper.advance(50)).toBe(1)
    expect(count()).toBe(1)
  })
  it('accumulates partial frames', () => {
    const { stepper, count } = make()
    stepper.advance(49)
    expect(count()).toBe(0)
    expect(stepper.alpha()).toBeCloseTo(0.98)
    stepper.advance(1)
    expect(count()).toBe(1)
  })
  it('caps catch-up after a long pause and drops the rest', () => {
    const { stepper, count } = make()
    expect(stepper.advance(10 * 60 * 1000)).toBe(MAX_TICKS_PER_FRAME)
    expect(stepper.advance(0)).toBe(0)
    expect(count()).toBe(MAX_TICKS_PER_FRAME)
  })
  it.each([-10, Number.NaN, Number.POSITIVE_INFINITY])('ignores elapsed %s', (bad) => {
    const { stepper, count } = make()
    expect(stepper.advance(bad)).toBe(0)
    expect(count()).toBe(0)
  })
})
