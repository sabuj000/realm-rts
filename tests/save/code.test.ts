/** Save codes: the word list, making a code, reading one typed loosely, and its hash. */
import { describe, expect, it } from 'vitest'
import { CODE_WORDS, codeHash, newCode, normaliseCode } from '../../src/save/code.ts'

const [a, b, c, d] = [CODE_WORDS[10]!, CODE_WORDS[200]!, CODE_WORDS[500]!, CODE_WORDS[1000]!]
const code = `${a}-${b}-${c}-${d}-7342`

describe('save codes', () => {
  it('has 1,024 distinct 3–6 letter lowercase words', () => {
    expect(CODE_WORDS).toHaveLength(1024)
    expect(new Set(CODE_WORDS).size).toBe(1024)
    for (const w of CODE_WORDS) expect(w).toMatch(/^[a-z]{3,6}$/)
  })

  it('makes four words and four digits', () => {
    const w0 = CODE_WORDS[0]!
    expect(newCode(() => 0)).toBe(`${w0}-${w0}-${w0}-${w0}-0000`)
    expect(newCode()).toMatch(/^([a-z]{3,6}-){4}\d{4}$/)
  })

  it('normalises loose typing', () => {
    expect(normaliseCode(code)).toBe(code)
    expect(normaliseCode(`  ${a.toUpperCase()} ${b}–${c.toUpperCase()}  ${d} 7342 `)).toBe(code)
    expect(normaliseCode(`${a}${b === '' ? '' : ' '}${b} ${c}-${d}—7342`)).toBe(code)
  })

  it('rejects a code with an unknown word or wrong digits', () => {
    expect(normaliseCode(`zzzzzz-${b}-${c}-${d}-7342`)).toBeNull()
    expect(normaliseCode(`${a}-${b}-${c}-7342`)).toBeNull()
    expect(normaliseCode(`${a}-${b}-${c}-${d}-123`)).toBeNull()
    expect(normaliseCode('')).toBeNull()
  })

  it('hashes the normalised code', async () => {
    const h = await codeHash(code)
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(await codeHash(` ${a.toUpperCase()} ${b} ${c} ${d} 7342`)).toBe(h)
  })
})
