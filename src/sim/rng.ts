/**
 * Seeded random number generator (Mulberry32).
 *
 * The game uses its own generator instead of `Math.random` so that the same
 * seed always produces the same battle: bugs can be replayed exactly and
 * tests can check outcomes. The whole generator state is one 32-bit integer,
 * which makes it cheap to save inside the world state and restore later.
 */

/** A deterministic source of random numbers. */
export type Rng = {
  /** Returns a float in [0, 1). */
  next(): number
  /** Returns an integer in [min, max], both included. Throws `RangeError` if `max < min`. */
  int(min: number, max: number): number
  /** Returns the current internal state; pass it to `restoreRng` to continue from here. */
  state(): number
}

/** 2^32, used to scale a 32-bit unsigned integer into [0, 1). */
const UINT32_RANGE = 4294967296

/**
 * Creates a generator from any number.
 * The seed is truncated and wrapped to an unsigned 32-bit integer;
 * NaN and infinities become 0, so every input yields a valid generator.
 */
export function createRng(seed: number): Rng {
  const normalized = Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 0
  return restoreRng(normalized)
}

/** Creates a generator that continues exactly from a state taken with `Rng.state()`. */
export function restoreRng(state: number): Rng {
  let s = state >>> 0

  const next = (): number => {
    // Mulberry32: advance the state by a fixed odd constant, then scramble it.
    // Math.imul keeps the multiplications in 32-bit integer arithmetic.
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE
  }

  return {
    next,
    int(min, max) {
      if (max < min) throw new RangeError(`int(${min}, ${max}): max is less than min`)
      return min + Math.floor(next() * (max - min + 1))
    },
    state: () => s,
  }
}
