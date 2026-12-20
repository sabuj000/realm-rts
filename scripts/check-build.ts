/**
 * Command-line check for the built site: every script and stylesheet that
 * `dist/index.html` loads from `assets/` must start with `/realm-rts/`.
 * GitHub Pages serves the game from that subfolder; with root paths
 * (`/assets/...`) the page would load blank. Run after `npm run build`.
 */
import { existsSync, readFileSync } from 'node:fs'

const INDEX = 'dist/index.html'
const BASE = '/realm-rts/'

if (!existsSync(INDEX)) {
  console.error(`✗ ${INDEX} not found, run npm run build first`)
  process.exit(1)
}

const html = readFileSync(INDEX, 'utf8')
// Collect the value of every src="..." and href="..." that points into assets/.
const urls = [...html.matchAll(/\b(?:src|href)="([^"]*assets\/[^"]*)"/g)].map((match) => match[1] ?? '')
const wrong = urls.filter((url) => !url.startsWith(BASE))

if (urls.length === 0) {
  console.error(`✗ ${INDEX} loads nothing from assets/; the build looks broken`)
  process.exit(1)
}
if (wrong.length > 0) {
  for (const url of wrong) console.error(`✗ ${url} does not start with ${BASE}`)
  process.exit(1)
}
console.log(`Build paths OK (${urls.length} files under ${BASE})`)
