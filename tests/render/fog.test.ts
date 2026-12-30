// Tests for the fog layer's pure part: turning fog into horizontal runs to draw.
import { describe, it, expect } from 'vitest'
import { fogRuns } from '../../src/render/FogLayer.ts'
import type { Fog } from '../../src/game/fog.ts'

const fog = (explored: number[], visible: number[], clear = false): Fog => ({
  width: 4, height: 2, explored: Uint8Array.from(explored), visible: Uint8Array.from(visible), clear, scratch: new Uint8Array(8),
})

describe('fog layer', () => {
  it('fog runs merge a row', () => {
    expect(fogRuns(fog([0, 0, 1, 1, 1, 1, 1, 1], [0, 0, 0, 1, 0, 0, 0, 0]))).toEqual([
      { y: 0, x: 0, length: 2, shade: 'black' },
      { y: 0, x: 2, length: 1, shade: 'grey' },
      { y: 1, x: 0, length: 4, shade: 'grey' },
    ])
  })

  it('a clear fog has no runs', () => {
    expect(fogRuns(fog([1, 1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1], true))).toEqual([])
  })
})
