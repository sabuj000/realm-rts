/**
 * The campaign's ten levels, in order. Each is a JSON file in this folder;
 * `checkLevel` checks them when a world is built, and the tests build every
 * level on every difficulty, so a mistake fails the test suite.
 */
import level01 from './01.json' with { type: 'json' }
import level02 from './02.json' with { type: 'json' }
import level03 from './03.json' with { type: 'json' }
import level04 from './04.json' with { type: 'json' }
import level05 from './05.json' with { type: 'json' }
import level06 from './06.json' with { type: 'json' }
import level07 from './07.json' with { type: 'json' }
import level08 from './08.json' with { type: 'json' }
import level09 from './09.json' with { type: 'json' }
import level10 from './10.json' with { type: 'json' }
import type { Level } from '../sim/level.ts'

/** Every level, level 1 first. JSON widens kinds and goal types to plain strings, hence the casts. */
export const LEVELS: readonly Level[] = [level01, level02, level03, level04, level05, level06, level07, level08, level09, level10] as unknown as Level[]

/** The level numbered `n` (1–10), or undefined. */
export function levelByNumber(n: number): Level | undefined {
  return LEVELS.find((l) => l.number === n)
}
