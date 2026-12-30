// Tests for the game session, which connects the simulation to real time.
import { describe, it, expect } from 'vitest'
import { createSession } from '../../src/game/session.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld } from '../../src/sim/world.ts'

describe('session', () => {
  it('turns real time into ticks', () => {
    const s = createSession(createWorld({ seed: 5, mapWidth: 64, mapHeight: 64 }))
    expect(s.update(1000 / 60)).toBe(0)
    expect(s.update(1000)).toBe(5)
    expect(s.world().tick).toBe(5)
  })
  it('runs 20 ticks per second at 60 fps', () => {
    const s = createSession(createWorld({ seed: 5, mapWidth: 64, mapHeight: 64 }))
    for (let i = 0; i < 60; i++) s.update(1000 / 60)
    expect(s.world().tick).toBe(20)
  })
  it('delivers an issued command on the next tick, not before', () => {
    const s = createSession(createWorld({ seed: 5, mapWidth: 64, mapHeight: 64 }))
    s.issue({ type: 'move', player: 0, unitIds: [1], target: { x: 12.5, y: 8.5 } })
    s.update(10) // less than one tick: the order waits
    expect(s.world().units[0]!.path).toEqual([])
    s.update(40) // completes the tick: the order is applied
    expect(s.world().units[0]!.path.length).toBe(6)
    for (let i = 0; i < 60; i++) s.update(50)
    expect([s.world().units[0]!.x, s.world().units[0]!.y]).toEqual([12.5, 8.5])
  })
  it('keeps the world from one tick earlier for smooth drawing', () => {
    const s = createSession(createWorld({ seed: 5, mapWidth: 64, mapHeight: 64 }))
    expect(s.previousWorld()).toBe(s.world())
    s.update(150) // three ticks
    expect(s.world().tick).toBe(3)
    expect(s.previousWorld().tick).toBe(2)
  })
  it('a finished mission stops the clock', () => {
    const w = createLevelWorld(levelByNumber(1)!, 'medium')
    const s = createSession({ ...w, mission: { ...w.mission!, outcome: 'won', endTick: 0 } })
    expect(s.update(1000)).toBe(0)
    expect(s.world().tick).toBe(0)
  })
})
