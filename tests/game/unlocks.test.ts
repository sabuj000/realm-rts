// Tests for unlocks: what star totals and wins open.
import { describe, it, expect } from 'vitest'
import { UNLOCKS, lookOf, newUnlocks, unlocked } from '../../src/game/unlocks.ts'
import { emptyProgress, parseProgress, type Progress } from '../../src/save/progress.ts'

/** Progress with `stars` stars, 3 per level from level 1, plus a 1-star remainder. */
const withStars = (stars: number): Progress => {
  const levels: Record<number, { medium: 1 | 2 | 3 }> = {}
  for (let n = 1; stars > 0; n++, stars -= 3) levels[n] = { medium: Math.min(3, stars) as 1 | 2 | 3 }
  return { ...emptyProgress(), levels }
}
const ids = (p: Progress) => unlocked(p).map((u) => u.id)

describe('unlocks', () => {
  it('free unlocks are always open', () => {
    expect(ids(emptyProgress())).toEqual(['blue', 'plain'])
  })

  it('stars open banners and styles', () => {
    expect(ids(withStars(12))).toEqual(['blue', 'green', 'purple', 'plain', 'rounded'])
    expect(ids(withStars(4))).toEqual(['blue', 'plain'])
  })

  it('free play opens after level 10 is won', () => {
    expect(ids(withStars(27))).not.toContain('free-play')
    expect(ids({ ...emptyProgress(), levels: { 10: { beginner: 1 } } })).toContain('free-play')
  })

  it('newUnlocks lists only what changed', () => {
    expect(newUnlocks(withStars(4), withStars(5)).map((u) => u.id)).toEqual(['green'])
    expect(newUnlocks(withStars(5), withStars(5))).toEqual([])
  })

  it('banner colours never match an enemy and are read as numbers', () => {
    const banners = UNLOCKS.filter((u) => u.kind === 'banner')
    expect(banners.map((u) => u.color)).toEqual([0x3b82f6, 0x15803d, 0xa855f7, 0x14b8a6, 0xf472b6])
    expect(banners.map((u) => u.name).at(-1)).toBe('Rose banner')
    for (const u of banners) expect([0xef4444, 0xf59e0b]).not.toContain(u.color)
  })

  it('a save naming an unknown banner or style loads with the default', () => {
    const p = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":"pink","buildingStyle":"rounded"}}')
    expect(p).toEqual({ ...emptyProgress(), settings: { banner: 'blue', buildingStyle: 'rounded', graphics: 'detailed', sound: 'on' } })
  })

  it('lookOf turns settings into colours and a style', () => {
    const all: Progress = { ...emptyProgress(), levels: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, { hard: 3 }])), settings: { banner: 'purple', buildingStyle: 'timber', graphics: 'detailed', sound: 'on' } }
    expect(lookOf(all)).toEqual({ banner: 0xa855f7, buildingStyle: 'timber', graphics: 'detailed', sound: 'on' })
    expect(lookOf(emptyProgress())).toEqual({ banner: 0x3b82f6, buildingStyle: 'plain', graphics: 'detailed', sound: 'on' })
  })

  it('a locked choice falls back to the default look', () => {
    const three: Progress = { ...emptyProgress(), levels: { 1: { hard: 3 } }, settings: { banner: 'purple', buildingStyle: 'timber', graphics: 'detailed', sound: 'on' } }
    expect(lookOf(three)).toEqual({ banner: 0x3b82f6, buildingStyle: 'plain', graphics: 'detailed', sound: 'on' })
  })

  it('banner colours stay clear of UI colours', () => {
    const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
    const distance = (a: number, b: number) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]!))
    for (const u of UNLOCKS.filter((x) => x.kind === 'banner')) {
      for (const ui of [0xffffff, 0x22c55e, 0xef4444, 0xf59e0b, 0x9ca3af]) expect(distance(u.color!, ui), `${u.id} vs ${ui.toString(16)}`).toBeGreaterThanOrEqual(60)
    }
  })

  it('lookOf carries the graphics setting', () => {
    expect(lookOf(emptyProgress()).graphics).toBe('detailed')
    expect(lookOf({ ...emptyProgress(), settings: { ...emptyProgress().settings, graphics: 'simple' } }).graphics).toBe('simple')
  })
})
