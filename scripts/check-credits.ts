/**
 * Command-line check: fails (exit code 1) if any file in `assets/` is missing
 * from CREDITS.md or has a license that isn't allowed. Run by `npm run check:credits` and CI.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { findCreditProblems, isIgnoredAsset } from './credits.ts'

const ASSETS_DIR = 'assets'

// List every file under assets/ (any depth), relative to assets/ with `/` separators on every OS.
const assetPaths = readdirSync(ASSETS_DIR, { recursive: true, encoding: 'utf8' })
  .filter((path) => statSync(join(ASSETS_DIR, path)).isFile())
  .map((path) => path.replaceAll('\\', '/'))

const problems = findCreditProblems(assetPaths, readFileSync('CREDITS.md', 'utf8'))

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`)
  console.error(`\n${problems.length} credits problem(s). See CONTRIBUTING.md, "Assets".`)
  process.exit(1)
}
const counted = assetPaths.filter((path) => !isIgnoredAsset(path)).length
console.log(`Credits OK (${counted} files)`)
