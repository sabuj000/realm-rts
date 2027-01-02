/**
 * A fingerprint of the game's rules: every file the simulation plays by
 * (src/sim, src/levels and the data files src/sim reads), with comments,
 * whitespace and a level's wording for the player removed, so editing a
 * comment or a hint doesn't count as a rule change.
 *
 * `npm run fingerprint` writes it, with the current rules version, to
 * src/save/rulesFingerprint.json; the rules test compares the two.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GAME_RULES_VERSION } from '../src/save/rules.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
/** Data files the simulation imports. */
const DATA = ['ai', 'buildings', 'cheats', 'difficulty', 'raids', 'research', 'units'].map((n) => `src/data/${n}.json`)

/** Every .ts and .json file under `dir`, relative to the repository root. */
function filesUnder(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') || f.endsWith('.json'))
    .map((f) => join(dir, f).replaceAll('\\', '/'))
}

/** A level's words for the player, which the simulation never reads: rewording them leaves a game in progress playable. */
const LEVEL_WORDING = ['title', 'teaches', 'story', 'hint', 'victory', 'defeat']

/** The part of `file` (its text `raw`) that counts as rules: a level file without its wording; any other file without comments; both without whitespace. */
export function ruleText(file: string, raw: string): string {
  if (file.startsWith('src/levels/') && file.endsWith('.json')) {
    const level = JSON.parse(raw) as Record<string, unknown>
    for (const key of LEVEL_WORDING) delete level[key]
    return JSON.stringify(level)
  }
  return raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '')
}

/** The hex SHA-256 of the rule files' rule text, in sorted path order. */
export function rulesFingerprint(): string {
  const hash = createHash('sha256')
  for (const file of [...filesUnder('src/sim'), ...filesUnder('src/levels'), ...DATA].sort()) {
    hash.update(`${file}\n${ruleText(file, readFileSync(join(ROOT, file), 'utf8'))}\n`)
  }
  return hash.digest('hex')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(ROOT, 'src/save/rulesFingerprint.json')
  writeFileSync(out, `${JSON.stringify({ version: GAME_RULES_VERSION, fingerprint: rulesFingerprint() }, null, 2)}\n`)
  console.log(`Wrote ${out}`)
}
