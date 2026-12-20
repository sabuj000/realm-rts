// Tests for the seeded random number generator: determinism, range and save/restore.
import { describe, it, expect } from 'vitest'
import { createRng, restoreRng } from '../../src/sim/rng.ts'

/** Draws `n` numbers from a fresh generator seeded with `seed`. */
const take = (seed: number, n: number) => {
  const rng = createRng(seed)
  return Array.from({ length: n }, () => rng.next())
}

describe('rng', () => {
  it('is deterministic for the same seed', () => {
    expect(take(42, 100)).toEqual(take(42, 100))
  })
  it('differs between seeds', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10))
  })
  it.each([0, -1, 3.7, 2 ** 40, Number.NaN])('stays in [0, 1) for seed %s', (seed) => {
    for (const v of take(seed, 1000)) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
  it('int covers both bounds and nothing outside', () => {
    const rng = createRng(7)
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) seen.add(rng.int(1, 6))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })
  it('int throws when max < min', () => {
    expect(() => createRng(1).int(5, 4)).toThrow(RangeError)
  })
  it('restores from state', () => {
    const a = createRng(99)
    a.next(); a.next()
    const b = restoreRng(a.state())
    expect(b.next()).toBe(a.next())
  })
})
