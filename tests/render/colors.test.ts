// Tests for player colours: the banner colours player 0 only.
import { describe, it, expect } from 'vitest'
import { colorOf, paletteFor } from '../../src/render/colors.ts'

describe('colours', () => {
  it('the banner colours player 0 only', () => {
    const palette = paletteFor(0x22c55e)
    expect(palette).toEqual([0x22c55e, 0xef4444, 0xf59e0b])
    expect(colorOf(0, palette)).toBe(0x22c55e)
    expect(colorOf(2, palette)).toBe(0xf59e0b)
    expect(colorOf(7, palette)).toBe(0x22c55e) // an unknown player falls back to the human's colour
  })
})
