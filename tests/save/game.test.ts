/** A game in progress as text: it comes back exactly, plays on exactly, and damaged or old text is refused. */
import { describe, expect, it } from 'vitest'
import { GAME_DROPPED_NOTE, decodeGame, encodeGame, fogFrom, type SavedGame } from '../../src/save/game.ts'
import { GAME_RULES_VERSION } from '../../src/save/rules.ts'
import { levelByNumber } from '../../src/levels/index.ts'
import { createLevelWorld } from '../../src/sim/level.ts'
import { createWorld, step, type World } from '../../src/sim/world.ts'
import { createFog } from '../../src/game/fog.ts'

const run = (world: World, ticks: number): World => {
  let w = world
  for (let i = 0; i < ticks; i++) w = step(w)
  return w
}

const saved = (world: World, start: SavedGame['start']): SavedGame => {
  const fog = createFog(world)
  return { rules: GAME_RULES_VERSION, start, world, explored: fog.explored, visible: fog.visible, clearSkies: false, camera: { x: 320, y: 240 }, savedAt: 1_700_000_000_000 }
}

describe('saving a game in progress', () => {
  const level6 = run(createLevelWorld(levelByNumber(6)!, 'medium'), 600)
  const game = saved(level6, { kind: 'level', level: 6, difficulty: 'medium' })

  it('round-trips a level in play', () => {
    const back = decodeGame(encodeGame(game))
    if ('error' in back) throw new Error(back.error)
    expect(back).toEqual(game)
    expect(back.world.taken).toBeInstanceOf(Map)
    expect(back.world.terrain.tiles).toBeInstanceOf(Uint8Array)
  })

  it('a continued game plays on exactly as the unbroken one', () => {
    const back = decodeGame(encodeGame(game))
    if ('error' in back) throw new Error(back.error)
    expect(run(back.world, 300)).toEqual(run(level6, 300))
  })

  it('round-trips free play', () => {
    const free = saved(run(createWorld({ seed: 2, mapWidth: 64, mapHeight: 64, difficulty: 'medium' }), 100), { kind: 'free', seed: 2, difficulty: 'medium' })
    expect(decodeGame(encodeGame(free))).toEqual(free)
  })

  it('rebuilds the fog that was saved', () => {
    const explored = new Uint8Array(game.explored.length).fill(1)
    const fog = fogFrom({ ...game, explored, clearSkies: true })
    expect(fog.explored).toEqual(explored)
    expect(fog.clear).toBe(true)
  })

  it('rejects damaged text', () => {
    expect(decodeGame('{')).toHaveProperty('error')
    expect(decodeGame('{"rules":1}')).toHaveProperty('error')
    expect(decodeGame(encodeGame({ ...game, explored: new Uint8Array(3) }))).toHaveProperty('error')
  })

  it('drops a game from other rules', () => {
    expect(decodeGame(encodeGame({ ...game, rules: GAME_RULES_VERSION + 1 }))).toEqual({ error: GAME_DROPPED_NOTE })
  })
})
