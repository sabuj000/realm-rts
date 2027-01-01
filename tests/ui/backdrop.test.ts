// Tests for the backdrop behind the menus: which picture each scene uses, and when it may move.
import { describe, it, expect } from 'vitest'
import { SCENE_IDS } from '../../src/game/story.ts'
import { sceneUrl, shouldAnimate } from '../../src/ui/backdrop.ts'

describe('backdrop', () => {
  it('animates only with detailed graphics and no reduced-motion request', () => {
    expect(shouldAnimate('detailed', false)).toBe(true)
    expect(shouldAnimate('simple', false)).toBe(false)
    expect(shouldAnimate('detailed', true)).toBe(false)
  })

  it('has a picture for every scene', () => {
    for (const id of SCENE_IDS) expect(sceneUrl(id)).toMatch(new RegExp(`${id}.*\\.webp`))
  })
})
