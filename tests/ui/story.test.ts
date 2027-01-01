// Tests for how the opening story moves from panel to panel and which keys it reads.
import { describe, it, expect } from 'vitest'
import { PANEL_MS, storyInput, storyStep } from '../../src/ui/story.ts'

describe('story player', () => {
  it('steps through five panels and ends', () => {
    expect(storyStep(0, 'next', 5)).toBe(1)
    expect(storyStep(3, 'timer', 5)).toBe(4)
    expect(storyStep(4, 'timer', 5)).toBe('done')
    expect(storyStep(4, 'next', 5)).toBe('done')
    expect(storyStep(0, 'back', 5)).toBe(0)
    expect(storyStep(3, 'back', 5)).toBe(2)
    expect(storyStep(2, 'skip', 5)).toBe('done')
  })

  it('reads keys', () => {
    for (const code of ['Enter', 'NumpadEnter', 'Space', 'ArrowRight']) expect(storyInput(code)).toBe('next')
    expect(storyInput('Escape')).toBe('skip')
    expect(storyInput('ArrowLeft')).toBe('back')
    expect(storyInput('Digit1')).toBeNull()
    expect(storyInput('KeyS')).toBeNull()
  })

  it('gives each panel eight seconds', () => expect(PANEL_MS).toBe(8000))
})
