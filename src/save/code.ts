/**
 * Save codes: the private words that bring a player's saves to another
 * device. A code is four words from an original list of 1,024 and a 4-digit
 * number, like `oak-river-falcon-lamp-7342`: about 53 bits, so it can't be
 * guessed against a rate-limited service. The service only ever sees the
 * SHA-256 of the normalised code, worked out here in the browser.
 */
import words from '../data/codeWords.json' with { type: 'json' }

/** The 1,024 words a code is made from, written for this game. */
export const CODE_WORDS: readonly string[] = words
const WORD_SET = new Set(CODE_WORDS)

/** A random whole number in [0, n), from the browser's secure generator, without modulo bias. */
function cryptoRandom(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buffer = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buffer)
    if (buffer[0]! < limit) return buffer[0]! % n
  }
}

/** A new save code; `random(n)` gives a whole number in [0, n) (secure by default, fixed in tests). */
export function newCode(random: (n: number) => number = cryptoRandom): string {
  const picked = Array.from({ length: 4 }, () => CODE_WORDS[random(CODE_WORDS.length)]!)
  return `${picked.join('-')}-${String(random(10_000)).padStart(4, '0')}`
}

/**
 * `text` as a code in its one written form (`w-w-w-w-dddd`), or null when it
 * isn't one. Letter case, spaces and any dashes are ignored, so a code read
 * out or retyped still works.
 */
export function normaliseCode(text: string): string | null {
  const parts = text.toLowerCase().split(/[^a-z0-9]+/).filter((p) => p !== '')
  if (parts.length !== 5) return null
  const digits = parts[4]!
  const named = parts.slice(0, 4)
  if (!/^\d{4}$/.test(digits) || !named.every((w) => WORD_SET.has(w))) return null
  return `${named.join('-')}-${digits}`
}

/** The hex SHA-256 of a code's normalised form: what the save service stores a save under. Throws for text that isn't a code. */
export async function codeHash(code: string): Promise<string> {
  const normal = normaliseCode(code)
  if (normal === null) throw new Error('not a save code')
  return sha256Hex(normal)
}

/**
 * The hash of a code kept on this device, taken as it was stored (lowercased),
 * so a code still works after one of its words leaves the list. For a code
 * made by `newCode` this equals `codeHash`.
 */
export function storedCodeHash(code: string): Promise<string> {
  return sha256Hex(code.trim().toLowerCase())
}

/** The SHA-256 of `text` as 64 hex digits. */
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
