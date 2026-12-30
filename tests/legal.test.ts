// Checks from the spec's legal list: no other game's names or cheat words in what players read, and the licence files in place.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const filesIn = (dir: string, ext: string) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`)

/** Game names a player could take this game to be part of. */
const GAME_NAMES = ['age of empires', 'age of mythology', 'empire earth', 'rise of nations', 'warcraft', 'starcraft', 'command & conquer', 'stronghold', 'settlers']

/** Cheat codes well known from other games, which ours must not reuse. */
const CHEAT_PHRASES = [
  'robin hood', "cheese steak jimmy's", 'lumberjack', 'rock on', 'pepperoni pizza', 'coinage', 'marco', 'polo', 'aegis', 'black death', 'i r winner',
  'photon man', 'big daddy', 'how do you turn this on', 'power overwhelming', 'show me the money', 'there is no cow level', 'black sheep wall',
  'operation cwal', 'greedisgood', 'iseedeadpeople', 'whosyourdaddy',
]

/** Every string anywhere inside a parsed JSON value. */
function jsonStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(jsonStrings)
  if (value && typeof value === 'object') return Object.values(value).flatMap(jsonStrings)
  return []
}

/** The contents of every quoted string literal in TypeScript source. */
const literals = (source: string) => [...source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? '')

/** The README without its Disclaimer section, which may name what the game is not. */
const readmeOutsideDisclaimer = () => read('README.md').replace(/## Disclaimer[\s\S]*?(?=\n## )/, '')

/** Everything a player reads: data, levels, UI and game-layer strings, the README and the page. */
function playerText(): { where: string; text: string }[] {
  const texts: { where: string; text: string }[] = []
  for (const file of [...filesIn('src/data', '.json'), ...filesIn('src/levels', '.json')]) {
    for (const text of jsonStrings(JSON.parse(read(file)))) texts.push({ where: file, text })
  }
  for (const file of [...filesIn('src/ui', '.ts'), ...filesIn('src/game', '.ts')]) {
    for (const text of literals(read(file))) texts.push({ where: file, text })
  }
  texts.push({ where: 'README.md', text: readmeOutsideDisclaimer() }, { where: 'index.html', text: read('index.html') })
  return texts
}

/** A case-insensitive whole-word pattern for `phrase`. */
const wholeWords = (phrase: string) => new RegExp(`(?<![\\w])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![\\w])`, 'i')

describe('legal', () => {
  it('no well-known game names or cheat words appear in player-facing text', () => {
    const texts = playerText()
    expect(texts.length).toBeGreaterThan(100) // the scan really found the text
    const found: string[] = []
    for (const phrase of [...GAME_NAMES, ...CHEAT_PHRASES]) {
      const pattern = wholeWords(phrase)
      for (const { where, text } of texts) if (pattern.test(text)) found.push(`'${phrase}' in ${where}`)
    }
    expect(found).toEqual([])
  })

  it('the scan catches a planted name', () => {
    expect(wholeWords('age of empires').test('Like Age  of Empires!')).toBe(true)
    expect(wholeWords('polo').test('Polonius')).toBe(false)
    expect(wholeWords("cheese steak jimmy's").test("try CHEESE STEAK JIMMY'S")).toBe(true)
  })

  it('the licence files are in place', () => {
    expect(read('LICENSE')).toContain('MIT License')
    expect(read('ASSETS-LICENSE')).toContain('CC BY 4.0')
    const contributing = read('CONTRIBUTING.md')
    expect(contributing).toContain('MIT License')
    expect(contributing).toContain('CC BY 4.0')
    expect(JSON.parse(read('package.json')).license).toBe('MIT')
  })

  it('the README disclaims any affiliation', () => {
    expect(read('README.md')).toContain('not affiliated')
  })

  it('the release is prepared', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.0')
    expect(read('CHANGELOG.md')).toMatch(/^## 1\.0\.0/m)
    const checklist = read('docs/release-checklist.md')
    for (const area of ['Name', 'Art and audio', 'Credits', 'Factions', 'Numbers', 'UI', 'Cheats', 'Licenses', 'AI-written code', 'Disclaimer']) {
      expect(checklist, area).toMatch(new RegExp(`^\\| ${area} \\|`, 'm'))
    }
  })
})
