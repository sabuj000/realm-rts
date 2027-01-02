/** The goal panel's folded or open state is remembered on this device between matches. */
import { describe, expect, it } from 'vitest'
import { HUD_KEY, loadGoalFolded, saveGoalFolded } from '../../src/save/hudPrefs.ts'
import type { Store } from '../../src/save/progress.ts'

/** A store backed by a plain object. */
function memory(): Store & { data: Record<string, string> } {
  const data: Record<string, string> = {}
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v } }
}

describe('goal panel preference', () => {
  it('is open until the player folds it, and remembers each choice', () => {
    const store = memory()
    expect(loadGoalFolded(store)).toBe(false)
    saveGoalFolded(store, true)
    expect(store.data[HUD_KEY]).toBe('{"goalFolded":true}')
    expect(loadGoalFolded(store)).toBe(true)
    saveGoalFolded(store, false)
    expect(loadGoalFolded(store)).toBe(false)
  })

  it('treats no storage, unreadable data and a failing store as open, and never throws', () => {
    expect(loadGoalFolded(null)).toBe(false)
    const store = memory()
    store.data[HUD_KEY] = 'not json'
    expect(loadGoalFolded(store)).toBe(false)
    store.data[HUD_KEY] = '{"goalFolded":"yes"}'
    expect(loadGoalFolded(store)).toBe(false)
    const broken: Store = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } }
    expect(loadGoalFolded(broken)).toBe(false)
    expect(() => saveGoalFolded(broken, true)).not.toThrow()
    expect(() => saveGoalFolded(null, true)).not.toThrow()
  })
})
