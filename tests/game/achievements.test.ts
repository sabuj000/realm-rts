// Tests for achievements: the list, and what a finished game earns.
import { describe, it, expect } from 'vitest'
import { ACHIEVEMENTS, earnedBy, recordGame } from '../../src/game/achievements.ts'
import type { GameRecord } from '../../src/game/rewards.ts'
import buildingData from '../../src/data/buildings.json' with { type: 'json' }
import { emptyProgress, parseProgress, recordResult, type Progress } from '../../src/save/progress.ts'

const record = (level: number, difficulty: GameRecord['difficulty'] = 'medium', over: Partial<GameRecord> = {}): GameRecord => ({
  level, difficulty, won: true, ticks: 100000, gathered: 0, soldiersTrained: 0, unitsTrained: 0, lostUnits: 50, lostBuildings: 5, built: {}, cheated: false, ...over,
})
/** Progress with levels 1..n won once on `difficulty`. */
const wonUpTo = (n: number, difficulty: GameRecord['difficulty'] = 'medium'): Progress => {
  let p = emptyProgress()
  for (let i = 1; i <= n; i++) p = recordResult(p, record(i, difficulty), 1)
  return p
}
/** `earnedBy` against progress that already includes `r`, as the plan defines it. */
const earned = (r: GameRecord, before: Progress = emptyProgress()) => earnedBy(r, recordResult(before, r, r.won ? 1 : 0))

describe('achievements', () => {
  it('there are 15 achievements with unique ids, names and text', () => {
    expect(ACHIEVEMENTS).toHaveLength(15)
    for (const key of ['id', 'name', 'text'] as const) expect(new Set(ACHIEVEMENTS.map((a) => a[key])).size).toBe(15)
  })

  it('every rule names a real level and building', () => {
    for (const { when } of ACHIEVEMENTS) {
      if (when.type === 'win' && when.level !== undefined) expect(when.level).toBeGreaterThanOrEqual(1)
      if (when.type === 'win' && when.level !== undefined) expect(when.level).toBeLessThanOrEqual(10)
      if (when.type === 'win' && when.check?.without) expect(Object.hasOwn(buildingData.buildings, when.check.without)).toBe(true)
    }
  })

  it('a first win earns First Light, once', () => {
    expect(earned(record(2))).toContain('first-victory')
    const already: Progress = { ...emptyProgress(), achievements: ['first-victory'] }
    expect(earned(record(2), already)).not.toContain('first-victory')
  })

  it('a loss earns nothing', () => {
    expect(earned(record(4, 'hard', { won: false, lostUnits: 0, lostBuildings: 0, ticks: 1 }))).toEqual([])
  })

  it('Camp Breaker needs hard', () => {
    expect(earned(record(4, 'medium'))).not.toContain('camp-breaker')
    expect(earned(record(4, 'hard'))).toContain('camp-breaker')
  })

  it('checks must hold: Safe Road needs no units lost', () => {
    expect(earned(record(6))).not.toContain('safe-road')
    expect(earned(record(6, 'medium', { lostUnits: 0 }))).toContain('safe-road')
  })

  it('The Long Campaign needs every level', () => {
    expect(earned(record(10), wonUpTo(9))).toContain('campaign')
    expect(earned(record(10), wonUpTo(8))).not.toContain('campaign')
    expect(earned(record(10), wonUpTo(9))).not.toContain('campaign-hard')
    expect(earned(record(10, 'hard'), wonUpTo(9, 'hard'))).toContain('campaign-hard')
  })

  it('A Sky Full of Stars at 30 stars', () => {
    let p = emptyProgress()
    for (let i = 1; i <= 9; i++) p = recordResult(p, record(i), 3)
    expect(earnedBy(record(10), recordResult(p, record(10), 2))).not.toContain('all-stars')
    expect(earnedBy(record(10), recordResult(p, record(10), 3))).toContain('all-stars')
  })

  it('recordGame adds new achievements once and reports them', () => {
    const first = recordGame(emptyProgress(), record(1), 1)
    expect(first.progress.levels[1]).toEqual({ medium: 1 })
    expect(first.newAchievements.map((a) => a.id)).toEqual(['first-victory'])
    expect(first.progress.achievements).toEqual(['first-victory'])
    const again = recordGame(first.progress, record(1), 1)
    expect(again.newAchievements).toEqual([])
    expect(again.progress.achievements).toEqual(['first-victory'])
  })

  it('unknown achievement ids are dropped when loading', () => {
    const p = parseProgress('{"version":1,"levels":{},"achievements":["not-a-thing","first-victory"],"settings":{}}')
    expect(p).toEqual({ ...emptyProgress(), achievements: ['first-victory'] })
  })

  it('full-harvest is called Early Harvest', () => {
    expect(ACHIEVEMENTS.find((a) => a.id === 'full-harvest')!.name).toBe('Early Harvest')
  })
})
