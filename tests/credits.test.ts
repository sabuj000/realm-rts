// Tests for the asset credits check that keeps every asset's license on record.
import { describe, it, expect } from 'vitest'
import { findCreditProblems, isIgnoredAsset } from '../scripts/credits.ts'

/** Builds a CREDITS.md document with the given table rows. */
const table = (...rows: string[]) =>
  ['# Credits', '', '| File | Author | Source | License |', '| --- | --- | --- | --- |', ...rows].join('\n')

describe('findCreditProblems', () => {
  it('passes with no assets', () => {
    expect(findCreditProblems(['.gitkeep'], table())).toEqual([])
  })
  it('passes a nested file with a space in its name', () => {
    const md = table('| `units/foot soldier.png` | Jo | https://kenney.nl | CC0-1.0 |')
    expect(findCreditProblems(['units/foot soldier.png'], md)).toEqual([])
  })
  it('flags an uncredited file', () => {
    expect(findCreditProblems(['tree.png'], table())).toEqual(['tree.png: not listed in CREDITS.md'])
  })
  it('flags a disallowed license', () => {
    const md = table('| tree.png | Jo | https://example.org | CC-BY-NC-4.0 |')
    expect(findCreditProblems(['tree.png'], md)).toEqual(['tree.png: license "CC-BY-NC-4.0" is not allowed'])
  })
  it('flags missing author or source', () => {
    const md = table('| tree.png |  |  | CC0-1.0 |')
    expect(findCreditProblems(['tree.png'], md)).toEqual(['tree.png: author is empty', 'tree.png: source is empty'])
  })
  it('flags a credit for a file that does not exist', () => {
    const md = table('| gone.png | Jo | https://x.org | CC0-1.0 |')
    expect(findCreditProblems([], md)).toEqual(['gone.png: listed in CREDITS.md but not in assets/'])
  })
  it('ignores operating-system files such as .DS_Store, at any depth', () => {
    expect(findCreditProblems(['.DS_Store', 'units/.DS_Store', 'units/Thumbs.db', 'desktop.ini'], table())).toEqual([])
  })
})

describe('isIgnoredAsset', () => {
  it('matches by file name, not by suffix', () => {
    expect(isIgnoredAsset('units/.gitkeep')).toBe(true)
    expect(isIgnoredAsset('units/.DS_Store')).toBe(true)
    expect(isIgnoredAsset('tree.gitkeep')).toBe(false)
  })
})
