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
    expect(banners.map((u) => u.color)).toEqual([0x3b82f6, 0x22c55e, 0xa855f7, 0x14b8a6, 0xe5e7eb])
    for (const u of banners) expect([0xef4444, 0xf59e0b]).not.toContain(u.color)
  })

  it('a save naming an unknown banner or style loads with the default', () => {
    const p = parseProgress('{"version":1,"levels":{},"achievements":[],"settings":{"banner":"pink","buildingStyle":"rounded"}}')
    expect(p).toEqual({ ...emptyProgress(), settings: { banner: 'blue', buildingStyle: 'rounded' } })
  })

  it('lookOf turns settings into colours and a style', () => {
    expect(lookOf({ banner: 'purple', buildingStyle: 'timber' })).toEqual({ banner: 0xa855f7, buildingStyle: 'timber' })
    expect(lookOf(emptyProgress().settings)).toEqual({ banner: 0x3b82f6, buildingStyle: 'plain' })
  })
})
