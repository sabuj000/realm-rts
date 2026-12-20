/**
 * Asset credits rules.
 *
 * Every art or audio file in `assets/` must have a row in CREDITS.md with its
 * author, source and an allowed license. This keeps the project legally safe
 * to share: no asset can be added without a record of where it came from.
 * The logic is pure (no file access) so it can be tested directly;
 * `check-credits.ts` runs it against the real files.
 */

/** Licenses that allow free use, change and sharing, including commercially. */
export const ALLOWED_LICENSES = ['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0'] as const

/**
 * File names that are never assets: `.gitkeep` keeps empty folders in git,
 * and the others are created by macOS Finder and Windows Explorer.
 */
const IGNORED_FILES = new Set(['.gitkeep', '.DS_Store', 'Thumbs.db', 'desktop.ini'])

/** True if the file at `path` (relative to `assets/`) is not an asset and needs no credit. */
export function isIgnoredAsset(path: string): boolean {
  return IGNORED_FILES.has(path.split('/').pop() ?? '')
}

/** One row of the CREDITS.md table. */
type CreditRow = { file: string; author: string; source: string; license: string }

/** Matches the table header that marks where the credits rows start. */
const HEADER = /^\|\s*File\s*\|\s*Author\s*\|\s*Source\s*\|\s*License\s*\|$/i

/** Matches the Markdown separator row (`| --- | --- |`). */
const SEPARATOR = /^\|(\s*:?-+:?\s*\|)+$/

/** Splits a Markdown table row into trimmed cells, dropping backticks around values. */
function cells(line: string): string[] {
  return line
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim().replace(/^`(.*)`$/, '$1'))
}

/** Reads the rows of the credits table; lines before the header and after the table are ignored. */
function parseCredits(markdown: string): CreditRow[] {
  const rows: CreditRow[] = []
  let inTable = false
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim()
    if (!inTable) {
      inTable = HEADER.test(line)
      continue
    }
    if (!line.startsWith('|')) break // the table ends at the first non-table line
    if (SEPARATOR.test(line)) continue
    const [file = '', author = '', source = '', license = ''] = cells(line)
    rows.push({ file, author, source, license })
  }
  return rows
}

/**
 * Compares the files in `assets/` with the CREDITS.md table.
 * `assetPaths` are relative to `assets/` and use `/` separators.
 * Returns one message per problem, sorted; an empty list means everything is credited.
 */
export function findCreditProblems(assetPaths: string[], creditsMarkdown: string): string[] {
  const problems: string[] = []
  const rows = parseCredits(creditsMarkdown)
  const assets = new Set(assetPaths.filter((path) => !isIgnoredAsset(path)))
  const credited = new Set(rows.map((row) => row.file))

  for (const asset of assets) {
    if (!credited.has(asset)) problems.push(`${asset}: not listed in CREDITS.md`)
  }
  for (const row of rows) {
    if (!assets.has(row.file)) problems.push(`${row.file}: listed in CREDITS.md but not in assets/`)
    if (!row.author) problems.push(`${row.file}: author is empty`)
    if (!row.source) problems.push(`${row.file}: source is empty`)
    if (!(ALLOWED_LICENSES as readonly string[]).includes(row.license)) {
      problems.push(`${row.file}: license "${row.license}" is not allowed`)
    }
  }
  return problems.sort()
}
