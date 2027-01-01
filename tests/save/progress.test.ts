// Tests for saved progress: loading, saving, best results, and export/import.
import { describe, it, expect } from 'vitest'
import type { GameRecord } from '../../src/game/rewards.ts'
import {
  BACKUP_KEY, PROBE_KEY, SAVE_KEY, bestMedal, mergeProgress, emptyProgress, exportPlayer, exportProgress, importPlayer, importProgress, loadProgress, markStorySeen, parseProgress, recordResult, saveProgress, starTotal,
  type Progress, type Store,
} from '../../src/save/progress.ts'

/** A store over a Map, like localStorage. */
function fakeStore(initial: Record<string, string> = {}): Store & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}
/** A store that refuses every read and write, like blocked storage. */
const throwingStore = (): Store => ({
  getItem: () => { throw new Error('denied') },
  setItem: () => { throw new Error('denied') },
})
const win = (level: number, difficulty: GameRecord['difficulty']): GameRecord => ({
  level, difficulty, won: true, ticks: 100, gathered: 0, soldiersTrained: 0, unitsTrained: 0, lostUnits: 0, lostBuildings: 0, built: {}, cheated: false,
})
const loss = (level: number): GameRecord => ({ ...win(level, 'hard'), won: false })
const NEWER = 'This progress was saved by a newer version of the game, so it won\'t be changed, and every level is open.'
const BLOCKED = 'Progress can\'t be saved in this browser, so every level is open.'
const UNREADABLE = 'Your saved progress couldn\'t be read, so the campaign starts again. A copy of it was kept.'

describe('progress', () => {
  it('a fresh store gives empty progress that can be saved', () => {
    expect(loadProgress(fakeStore())).toEqual({ progress: emptyProgress(), canSave: true, note: null })
    expect(emptyProgress()).toEqual({ version: 1, levels: {}, achievements: [], settings: { banner: 'blue', buildingStyle: 'plain', graphics: 'detailed', sound: 'on' } })
  })

  it('progress survives a save and a load', () => {
    const store = fakeStore()
    expect(saveProgress(store, recordResult(emptyProgress(), win(1, 'medium'), 2))).toBe(true)
    expect(loadProgress(store).progress.levels[1]).toEqual({ medium: 2 })
  })

  it('a worse result never lowers a best', () => {
    let p = recordResult(emptyProgress(), win(1, 'hard'), 3)
    p = recordResult(p, win(1, 'hard'), 1)
    p = recordResult(p, loss(1), 0)
    expect(p.levels[1]).toEqual({ hard: 3 })
    p = recordResult(p, win(1, 'beginner'), 2)
    expect(p.levels[1]).toEqual({ hard: 3, beginner: 2 })
    expect(starTotal(p)).toBe(3)
  })

  it('a loss leaves progress as it was', () => {
    const p = emptyProgress()
    expect(recordResult(p, loss(2), 0)).toBe(p)
  })

  it('starTotal takes the best difficulty per level', () => {
    const p: Progress = { ...emptyProgress(), levels: { 1: { beginner: 3, hard: 1 }, 2: { medium: 2 } } }
    expect(starTotal(p)).toBe(5)
  })

  it('bestMedal is the highest difficulty won', () => {
    expect(bestMedal({ beginner: 3, medium: 1 })).toBe('silver')
    expect(bestMedal({ hard: 1 })).toBe('gold')
    expect(bestMedal({})).toBeNull()
  })

  it('unreadable saves load as empty and are backed up', () => {
    for (const text of [
      '{', '[]', 'null', '{"version":1,"levels":{"1":{"hard":4}},"achievements":[],"settings":{}}',
      '{"version":1,"levels":{"11":{"hard":1}},"achievements":[],"settings":{}}',
      '{"version":1,"levels":{"1":{"easy":1}},"achievements":[],"settings":{}}',
      '{"version":1,"levels":{},"achievements":"x","settings":{}}',
    ]) {
      const store = fakeStore({ [SAVE_KEY]: text })
      expect(loadProgress(store)).toEqual({ progress: emptyProgress(), canSave: true, note: UNREADABLE })
      expect(store.data.get(BACKUP_KEY)).toBe(text)
    }
  })

  it('unknown settings fall back to the defaults', () => {
    const p = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":7}}')
    expect(p).toEqual(emptyProgress())
  })

  it('a newer save loads as read-only', () => {
    const text = '{"version":2,"levels":{},"achievements":[],"settings":{}}'
    const store = fakeStore({ [SAVE_KEY]: text })
    expect(loadProgress(store)).toEqual({ progress: emptyProgress(), canSave: false, note: NEWER })
    expect('error' in parseProgress(text)).toBe(true)
    expect(store.data.get(BACKUP_KEY)).toBeUndefined()
  })

  it('a store that throws still plays', () => {
    expect(loadProgress(throwingStore())).toEqual({ progress: emptyProgress(), canSave: false, note: BLOCKED })
    expect(loadProgress(null)).toEqual({ progress: emptyProgress(), canSave: false, note: BLOCKED })
    expect(saveProgress(throwingStore(), emptyProgress())).toBe(false)
    expect(saveProgress(null, emptyProgress())).toBe(false)
  })

  it('a store that reads but refuses writes keeps the save and shows the note', () => {
    const text = JSON.stringify({ ...emptyProgress(), levels: { 1: { hard: 2 } } })
    const readOnly: Store = { getItem: () => text, setItem: () => { throw new Error('QuotaExceededError') } }
    expect(loadProgress(readOnly)).toEqual({ progress: { ...emptyProgress(), levels: { 1: { hard: 2 } } }, canSave: false, note: BLOCKED })
  })

  it('export then import gives the same progress', () => {
    const p: Progress = { ...recordResult(emptyProgress(), win(3, 'hard'), 2), settings: { banner: 'green', buildingStyle: 'rounded', graphics: 'detailed', sound: 'on' } }
    expect(importProgress(exportProgress(p))).toEqual(p)
  })

  it('import refuses bad files', () => {
    for (const text of ['hello', '{}', '{"version":1,"levels":{"1":{"hard":7}},"achievements":[],"settings":{}}']) {
      expect('error' in (importProgress(text) as object)).toBe(true)
    }
    expect(importProgress('{"version":2,"levels":{},"achievements":[],"settings":{}}')).toEqual({ error: 'This file comes from a newer version of the game.' })
  })

  it('merging keeps the best of both saves', () => {
    const a: Progress = { ...emptyProgress(), levels: { 1: { hard: 1, medium: 3 } }, achievements: ['first-victory'] }
    const b: Progress = { ...emptyProgress(), levels: { 1: { hard: 2 }, 2: { beginner: 1 } }, achievements: ['camp-breaker', 'first-victory'], settings: { banner: 'green', buildingStyle: 'plain', graphics: 'detailed', sound: 'on' } }
    expect(mergeProgress(a, b)).toEqual({
      version: 1,
      levels: { 1: { hard: 2, medium: 3 }, 2: { beginner: 1 } },
      achievements: ['first-victory', 'camp-breaker'],
      settings: { banner: 'green', buildingStyle: 'plain', graphics: 'detailed', sound: 'on' },
    })
  })

  it('loading writes no probe key and removes the old one', () => {
    const text = JSON.stringify(recordResult(emptyProgress(), win(1, 'medium'), 2))
    const store = fakeStore({ [SAVE_KEY]: text, [PROBE_KEY]: '1' })
    const removed: string[] = []
    const withRemove: Store = { ...store, removeItem: (k) => { removed.push(k); store.data.delete(k) } }
    expect(loadProgress(withRemove).canSave).toBe(true)
    expect(store.data.has(PROBE_KEY)).toBe(false)
    expect(removed).toEqual([PROBE_KEY])
    expect(store.data.get(SAVE_KEY)).toBe(text)
  })

  it('a fresh browser saves empty progress at load', () => {
    const store = fakeStore()
    loadProgress(store)
    expect([...store.data.keys()]).toEqual([SAVE_KEY])
    expect(JSON.parse(store.data.get(SAVE_KEY)!)).toEqual(emptyProgress())
  })

  it('a white banner loads as blue', () => {
    const p = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":"white","buildingStyle":"plain"}}')
    expect('error' in p ? null : p.settings.banner).toBe('blue')
  })

  it('graphics defaults to detailed, and old saves load with it', () => {
    expect(emptyProgress().settings.graphics).toBe('detailed')
    const m9 = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":"blue","buildingStyle":"plain"}}')
    expect('error' in m9 ? null : m9.settings.graphics).toBe('detailed')
    const shiny = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"graphics":"shiny"}}')
    expect('error' in shiny ? null : shiny.settings.graphics).toBe('detailed')
    const simple = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"graphics":"simple"}}')
    expect('error' in simple ? null : simple.settings.graphics).toBe('simple')
  })

  it('export and import keep the graphics setting', () => {
    const p: Progress = { ...emptyProgress(), settings: { ...emptyProgress().settings, graphics: 'simple' } }
    expect(importProgress(exportProgress(p))).toEqual(p)
  })

  it('sound defaults to on, and old saves load with it', () => {
    expect(emptyProgress().settings.sound).toBe('on')
    const m9 = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":"blue","buildingStyle":"plain"}}')
    expect('error' in m9 ? null : m9.settings.sound).toBe('on')
    const off = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"sound":"off"}}')
    expect('error' in off ? null : off.settings.sound).toBe('off')
    const loud = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"sound":"loud"}}')
    expect('error' in loud ? null : loud.settings.sound).toBe('on')
  })
})

describe('player files', () => {
  const player = {
    id: 'p', name: 'Asha', code: 'x', progress: { ...emptyProgress(), levels: { 3: { hard: 2 } } } as Progress,
    game: '{"rules":1,"savedAt":5}', savedAt: 1, dirty: false, sentAt: null,
  }

  it('export includes the game in progress, and import brings it back', () => {
    const text = exportPlayer(player)
    expect(JSON.parse(text)).toMatchObject({ kind: 'realm-rts-player', name: 'Asha', game: player.game })
    expect(text).not.toContain('"code"')
    const back = importPlayer(text)
    if ('error' in back) throw new Error(back.error)
    expect(back.progress.levels).toEqual({ 3: { hard: 2 } })
    expect(back.game).toBe(player.game)
  })

  it('import still reads a 1.x progress file', () => {
    const back = importPlayer(exportProgress({ ...emptyProgress(), levels: { 1: { medium: 1 } } }))
    if ('error' in back) throw new Error(back.error)
    expect(back).toEqual({ progress: { ...emptyProgress(), levels: { 1: { medium: 1 } } }, game: null })
    expect('error' in importPlayer('{"kind":"realm-rts-player","progress":5}')).toBe(true)
    expect('error' in importPlayer('not json')).toBe(true)
  })

  it('keeps storySeen only when true, and an old save reads as not seen', () => {
    const p = parseProgress(JSON.stringify({ ...emptyProgress(), storySeen: true }))
    expect('error' in p ? null : p.storySeen).toBe(true)
    const old = parseProgress(JSON.stringify(emptyProgress()))
    expect('error' in old ? 'x' : old.storySeen).toBeUndefined()
    const odd = parseProgress(JSON.stringify({ ...emptyProgress(), storySeen: 'yes' }))
    expect('error' in odd ? 'x' : odd.storySeen).toBeUndefined()
  })

  it('merging keeps storySeen from either side', () => {
    expect(mergeProgress(markStorySeen(emptyProgress()), emptyProgress()).storySeen).toBe(true)
    expect(mergeProgress(emptyProgress(), markStorySeen(emptyProgress())).storySeen).toBe(true)
    expect(mergeProgress(emptyProgress(), emptyProgress()).storySeen).toBeUndefined()
  })
})
