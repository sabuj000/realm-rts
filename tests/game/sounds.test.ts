// Tests for which sounds a tick makes, the recipes, and the repeat throttle.
import { describe, it, expect } from 'vitest'
import { SOUND_IDS, SOUND_RECIPES, createThrottle, soundsBetween } from '../../src/game/sounds.ts'
import { createFog, updateFog } from '../../src/game/fog.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { step, type World } from '../../src/sim/world.ts'

const level1 = (): World => createLevelWorld(levelByNumber(1)!, 'medium')
/** `w` with player 0's state changed. */
const mine = (w: World, change: Partial<World['players'][number]>): World => ({ ...w, players: w.players.map((p, i) => (i === 0 ? { ...p, ...change } : p)) })

describe('sounds', () => {
  it('every sound has a short, quiet recipe', () => {
    expect(SOUND_IDS.length).toBe(12)
    for (const id of SOUND_IDS) {
      const r = SOUND_RECIPES[id]
      expect(r, id).toBeDefined()
      expect(r.gain, id).toBeLessThanOrEqual(0.3)
      expect(r.gain, id).toBeGreaterThan(0)
      expect(r.notes.length * r.noteMs, id).toBeLessThanOrEqual(1500)
      expect(['sine', 'square', 'triangle', 'sawtooth'], id).toContain(r.wave)
    }
  })

  it('a finished building, a trained unit and a new age each make their sound once', () => {
    const before = level1()
    const fog = createFog(before)
    expect(soundsBetween(before, before, fog)).toEqual([])
    expect(soundsBetween(before, mine(before, { built: { house: 1 } }), fog)).toEqual(['built'])
    expect(soundsBetween(before, mine(before, { trained: { worker: 1 } }), fog)).toEqual(['trained'])
    expect(soundsBetween(before, mine(before, { age: 1 }), fog)).toEqual(['age'])
    expect(soundsBetween(before, mine(before, { lostUnits: 2 }), fog)).toEqual(['death'])
    // Several at once come in a fixed order, each once.
    expect(soundsBetween(before, mine(before, { age: 1, built: { house: 2 }, trained: { worker: 3 } }), fog)).toEqual(['age', 'built', 'trained'])
  })

  it('winning makes the victory sound and nothing plays after', () => {
    const before = level1()
    const fog = createFog(before)
    const won: World = { ...mine(before, { built: { house: 1 } }), mission: { ...before.mission!, outcome: 'won', endTick: 10 } }
    expect(soundsBetween(before, won, fog)).toEqual(['victory', 'built'])
    expect(soundsBetween(won, mine(won, { built: { house: 2 } }), fog)).toEqual([])
    const lost: World = { ...before, mission: { ...before.mission!, outcome: 'lost', endTick: 10 } }
    expect(soundsBetween(before, lost, fog)).toEqual(['defeat'])
  })

  it('a hidden fight is silent', () => {
    const before = level1()
    const fog = createFog(before)
    const far = { from: { x: before.mapWidth - 2, y: before.mapHeight - 2 }, to: { x: before.mapWidth - 3, y: before.mapHeight - 2 } }
    const shooting: World = { ...before, shots: [far] }
    expect(soundsBetween(before, shooting, fog)).toEqual([])
    updateFog(fog, mine(before, { cheats: ['clear-skies'] })) // the cheat that shows the whole map
    expect(soundsBetween(before, shooting, fog)).toEqual(['hit'])
  })

  it('the throttle lets a sound repeat only after the gap', () => {
    const allow = createThrottle(120)
    expect(allow('hit', 0)).toBe(true)
    expect(allow('hit', 50)).toBe(false)
    expect(allow('death', 50)).toBe(true)
    expect(allow('hit', 119)).toBe(false)
    expect(allow('hit', 120)).toBe(true)
  })

  it('the raid sound plays only while a raider camp stands', () => {
    const idle = (n: number) => {
      let w = createLevelWorld(levelByNumber(n)!, 'medium')
      const fog = createFog(w)
      const heard: string[] = []
      while (w.tick < w.raids.firstTick + 2) {
        const next = step(w)
        updateFog(fog, next)
        heard.push(...soundsBetween(w, next, fog))
        w = next
      }
      return heard
    }
    expect(idle(1)).not.toContain('raid') // no camp on level 1
    expect(idle(3)).toContain('raid') // level 3's camp sends its first raid
  }, 30_000)
})
