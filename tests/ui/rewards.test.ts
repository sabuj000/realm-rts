// Tests for the pure parts of the rewards screen.
import { describe, it, expect } from 'vitest'
import { chooseGraphics, chooseSetting, chooseSound, rewardsView } from '../../src/ui/rewards.ts'
import { emptyProgress, type Progress } from '../../src/save/progress.ts'

/** Progress with 3 stars on each of levels 1..n (medium). */
const threeStarsUpTo = (n: number): Progress => {
  const levels: Progress['levels'] = {}
  for (let i = 1; i <= n; i++) (levels as Record<number, object>)[i] = { medium: 3 }
  return { ...emptyProgress(), levels }
}

describe('rewards screen', () => {
  it('a new game shows 0 of 30 stars and 15 locked achievements', () => {
    const view = rewardsView(emptyProgress())
    expect(view.total).toBe('0 of 30 stars')
    expect(view.achievements).toHaveLength(15)
    expect(view.achievements.every((a) => !a.earned)).toBe(true)
    expect(view.levels[0]).toEqual({ number: 1, title: 'First Harvest', stars: 0, medal: null })
  })

  it('earned achievements come first', () => {
    const view = rewardsView({ ...emptyProgress(), achievements: ['camp-breaker'] })
    expect(view.achievements[0]).toMatchObject({ id: 'camp-breaker', name: 'Camp Breaker', earned: true })
    expect(view.achievements[1]!.earned).toBe(false)
  })

  it('locked unlocks say what opens them', () => {
    const unlocks = rewardsView(emptyProgress()).unlocks
    expect(unlocks.find((u) => u.id === 'green')).toMatchObject({ open: false, chosen: false, needs: '5 stars' })
    expect(unlocks.find((u) => u.id === 'free-play')).toMatchObject({ open: false, needs: 'Win level 10' })
    expect(unlocks.find((u) => u.id === 'blue')).toMatchObject({ open: true, chosen: true, needs: null })
  })

  it('choosing a locked banner changes nothing; an unlocked one is saved in settings', () => {
    const p = threeStarsUpTo(4) // 12 stars
    expect(chooseSetting(p, 'banner', 'teal')).toBe(p)
    expect(chooseSetting(p, 'banner', 'nope')).toBe(p)
    expect(chooseSetting(p, 'banner', 'purple').settings).toEqual({ banner: 'purple', buildingStyle: 'plain', graphics: 'detailed', sound: 'on' })
    expect(chooseSetting(p, 'buildingStyle', 'rounded').settings).toEqual({ banner: 'blue', buildingStyle: 'rounded', graphics: 'detailed', sound: 'on' })
    expect(chooseSetting(p, 'buildingStyle', 'purple')).toBe(p) // a banner id is not a style
  })

  it('the graphics setting can be switched at any time', () => {
    const p = emptyProgress()
    expect(chooseGraphics(p, 'simple').settings.graphics).toBe('simple')
    expect(chooseGraphics(chooseGraphics(p, 'simple'), 'detailed').settings).toEqual(p.settings)
  })

  it('the sound setting can be switched at any time', () => {
    const p = emptyProgress()
    expect(chooseSound(p, 'off').settings.sound).toBe('off')
    expect(chooseSound(chooseSound(p, 'off'), 'on').settings).toEqual(p.settings)
  })
})
