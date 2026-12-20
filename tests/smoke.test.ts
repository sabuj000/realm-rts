// Smoke test: proves the toolchain (TypeScript, Vitest, module paths) is wired up.
import { describe, it, expect } from 'vitest'
import { TICK_RATE } from '../src/sim/constants.ts'

describe('project setup', () => {
  it('exposes the simulation tick rate', () => {
    expect(TICK_RATE).toBe(20)
  })
})
