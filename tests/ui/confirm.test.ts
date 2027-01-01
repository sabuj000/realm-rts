/** The yes/no box: it only needs a DOM, so this checks the answer logic through a tiny fake document. */
import { describe, expect, it } from 'vitest'
import { confirmAnswer } from '../../src/ui/confirm.ts'

describe('confirm box', () => {
  it('Enter or Y says yes; Escape or N says no; other keys say nothing', () => {
    expect(confirmAnswer('Enter')).toBe(true)
    expect(confirmAnswer('KeyY')).toBe(true)
    expect(confirmAnswer('Escape')).toBe(false)
    expect(confirmAnswer('KeyN')).toBe(false)
    expect(confirmAnswer('KeyQ')).toBeNull()
  })
})
