// Tests for the game session, which connects the simulation to real time.
import { describe, it, expect } from 'vitest'
import { createSession } from '../../src/game/session.ts'

describe('session', () => {
  it('turns real time into ticks', () => {
    const s = createSession({ seed: 5, mapWidth: 64, mapHeight: 64 })
    expect(s.update(1000 / 60)).toBe(0)
    expect(s.update(1000)).toBe(5)
    expect(s.world().tick).toBe(5)
  })
  it('runs 20 ticks per second at 60 fps', () => {
    const s = createSession({ seed: 5, mapWidth: 64, mapHeight: 64 })
    for (let i = 0; i < 60; i++) s.update(1000 / 60)
    expect(s.world().tick).toBe(20)
  })
})
