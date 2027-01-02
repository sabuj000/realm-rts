/** A saved game can only be continued under the rules it was played by: changing them must raise the rules version. */
import { describe, expect, it } from 'vitest'
import { ruleText, rulesFingerprint } from '../../scripts/rules-fingerprint.ts'
import { GAME_RULES_VERSION } from '../../src/save/rules.ts'
import recorded from '../../src/save/rulesFingerprint.json' with { type: 'json' }

describe('game rules version', () => {
  it('the rules fingerprint matches, or GAME_RULES_VERSION was raised', () => {
    expect({ version: GAME_RULES_VERSION, fingerprint: rulesFingerprint() }, 'Game rules changed: raise GAME_RULES_VERSION in src/save/rules.ts and run npm run fingerprint').toEqual(recorded)
  })

  it("a level's wording is not a rule, but its goal is", () => {
    const level = (over: object) => JSON.stringify({ number: 1, title: 'A', teaches: 'B', story: ['C'], hint: 'D', victory: 'E', defeat: 'F', goal: { type: 'gather', amount: 200 }, ...over })
    const file = 'src/levels/01.json'
    expect(ruleText(file, level({ title: 'X', teaches: 'X', story: ['X'], hint: 'X', victory: 'X', defeat: 'X' }))).toBe(ruleText(file, level({})))
    expect(ruleText(file, level({ goal: { type: 'gather', amount: 300 } }))).not.toBe(ruleText(file, level({})))
    expect(ruleText('src/sim/a.ts', 'const a = 1 // note')).toBe('consta=1')
  })
})
