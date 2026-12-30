// Tests for finishing a game: scoring, recording and saving it once.
import { describe, it, expect } from 'vitest'
import { levelByNumber } from '../../src/levels/index.ts'
import type { GameRecord } from '../../src/game/rewards.ts'
import { finishGame } from '../../src/save/finish.ts'
import { SAVE_KEY, loadProgress, type Store } from '../../src/save/progress.ts'

function fakeStore(initial: Record<string, string> = {}): Store & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}
/** A level-1 win on medium earning all three stars. */
const win: GameRecord = { level: 1, difficulty: 'medium', won: true, ticks: 100, gathered: 1500, soldiersTrained: 0, unitsTrained: 0, lostUnits: 0, lostBuildings: 0, built: {} }
const level1 = levelByNumber(1)!

describe('finishing a game', () => {
  it('a finished game is saved', () => {
    const store = fakeStore()
    const result = finishGame(loadProgress(store), store, level1, win)
    expect(result.stars).toBe(3)
    expect(result.saved).toBe(true)
    expect(result.news.achievements.map((a) => a.id)).toContain('first-victory')
    expect(loadProgress(store).progress.levels[1]).toEqual({ medium: 3 })
    expect(result.loaded.progress.levels[1]).toEqual({ medium: 3 })
  })

  it('a newer save is never overwritten', () => {
    const text = '{"version":2,"levels":{},"achievements":[],"settings":{}}'
    const store = fakeStore({ [SAVE_KEY]: text })
    const result = finishGame(loadProgress(store), store, level1, win)
    expect(result.saved).toBe(false)
    expect(store.data.get(SAVE_KEY)).toBe(text)
    expect(result.stars).toBe(3) // the player still sees what they earned
  })

  it('a loss saves nothing new', () => {
    const store = fakeStore()
    finishGame(loadProgress(store), store, level1, win)
    const before = store.data.get(SAVE_KEY)
    const result = finishGame(loadProgress(store), store, level1, { ...win, won: false })
    expect(result.stars).toBe(0)
    expect(result.news).toEqual({ achievements: [], unlocks: [] })
    expect(store.data.get(SAVE_KEY)).toBe(before)
  })

  it('news lists unlocks the game opened', () => {
    const store = fakeStore({ [SAVE_KEY]: JSON.stringify({ version: 1, levels: { 2: { medium: 2 } }, achievements: ['first-victory'], settings: {} }) })
    const result = finishGame(loadProgress(store), store, level1, win)
    expect(result.news.unlocks.map((u) => u.id)).toEqual(['green'])
  })
})
