/** A saved game can only be continued under the rules it was played by: changing them must raise the rules version. */
import { describe, expect, it } from 'vitest'
import { rulesFingerprint } from '../../scripts/rules-fingerprint.ts'
import { GAME_RULES_VERSION } from '../../src/save/rules.ts'
import recorded from '../../src/save/rulesFingerprint.json' with { type: 'json' }

describe('game rules version', () => {
  it('the rules fingerprint matches, or GAME_RULES_VERSION was raised', () => {
    expect({ version: GAME_RULES_VERSION, fingerprint: rulesFingerprint() }, 'Game rules changed: raise GAME_RULES_VERSION in src/save/rules.ts and run npm run fingerprint').toEqual(recorded)
  })
})
