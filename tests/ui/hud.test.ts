// Tests for the HUD's pure text helpers.
import { describe, it, expect } from 'vitest'
import { raidText } from '../../src/ui/hud.ts'
import { createWorld, type World } from '../../src/sim/world.ts'

describe('hud', () => {
  it('raidText returns null when there is no camp', () => {
    expect(raidText(createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 }))).toBeNull()
  })

  it('raidText counts down to the next raid while a camp stands', () => {
    const w = createWorld({ seed: 1, mapWidth: 64, mapHeight: 64 })
    const camp: World = { ...w, buildings: w.buildings.map((b) => (b.id === 7 ? { ...b, kind: 'raiderCamp' as const } : b)) }
    expect(raidText(camp)).toBe('Next raid 5:00')
  })
})
