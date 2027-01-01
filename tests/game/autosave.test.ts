/** When the game in progress is saved: every 30 s of play, at once when the page is left, and cleared at the end. */
import { describe, expect, it } from 'vitest'
import { AUTOSAVE_MS, createAutosave } from '../../src/game/autosave.ts'
import type { SavedGame } from '../../src/save/game.ts'

const snap = { savedAt: 1 } as unknown as SavedGame

function harness() {
  const saves: { game: SavedGame | null; reason: string }[] = []
  const clock = { t: 0 }
  const auto = createAutosave((game, reason) => saves.push({ game, reason }), () => snap, () => clock.t)
  return { saves, clock, auto }
}

describe('autosave', () => {
  it('saves every 30 s of play, not more', () => {
    const h = harness()
    expect(AUTOSAVE_MS).toBe(30_000)
    for (const s of [0, 10, 29]) h.auto.tick(s * 1000)
    expect(h.saves).toHaveLength(0)
    h.auto.tick(31_000)
    expect(h.saves).toEqual([{ game: snap, reason: 'play' }])
    h.auto.tick(40_000)
    expect(h.saves).toHaveLength(1)
  })

  it('saves synchronously on pagehide', () => {
    const h = harness()
    h.auto.leave()
    expect(h.saves).toEqual([{ game: snap, reason: 'leave' }])
  })

  it('the end of a level clears the saved game', () => {
    const h = harness()
    h.auto.end()
    expect(h.saves).toEqual([{ game: null, reason: 'end' }])
    // Nothing is saved after the end, even on leaving.
    h.auto.tick(60_000)
    h.auto.leave()
    expect(h.saves).toHaveLength(1)
  })
})
