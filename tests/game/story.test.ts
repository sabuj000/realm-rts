// Tests for the opening story's text and when it plays.
import { describe, it, expect } from 'vitest'
import { SCENE_IDS, STORY, TAGLINE, shouldPlayStory } from '../../src/game/story.ts'
import { emptyProgress, markStorySeen } from '../../src/save/progress.ts'

describe('opening story', () => {
  it('has five panels, one per scene, with the spec text', () => {
    expect(SCENE_IDS).toEqual(['valley', 'burning', 'silence', 'return', 'rising'])
    expect(STORY.map((p) => p.scene)).toEqual(['valley', 'burning', 'silence', 'return', 'rising'])
    expect(STORY[0]!.lines[0]).toBe('Long ago, the valley of Larkvale kept its banners on the hill above the river.')
    expect(STORY[4]!.lines.join(' ')).toBe('Build a town. Raise an army. Take back the valley. The banners are waking.')
    for (const p of STORY) {
      expect(p.lines).toHaveLength(2)
      for (const l of p.lines) expect(l.length).toBeLessThanOrEqual(110)
    }
    expect(TAGLINE).toBe('Raise the banners. Take back the valley.')
  })

  it('plays once, only on the launch page, only where progress is kept', () => {
    const fresh = emptyProgress()
    expect(shouldPlayStory(fresh, true, false)).toBe(true)
    expect(shouldPlayStory(markStorySeen(fresh), true, false)).toBe(false)
    expect(shouldPlayStory(fresh, false, false)).toBe(false)
    expect(shouldPlayStory(fresh, true, true)).toBe(false)
  })
})
