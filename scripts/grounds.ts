/**
 * `npm run grounds`: bakes every campaign level's ground (`art/groundBake.ts`)
 * into `assets/grounds/level-NN.webp`, 32 px per tile.
 *
 * Works like `npm run scenes`: Vite serves `art/`, headless Chromium renders
 * with software WebGL, and each picture comes back as a WebP data URL,
 * written at the highest quality that keeps it within the size budget. Pass
 * level numbers to bake only those. Run it after changing the ground model or
 * a level's map, look at the pictures, then commit them.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { LEVELS } from '../src/levels/index.ts'

const OUT = 'assets/grounds'
const PORT = 5185
/** Largest file allowed per level; `tests/art/grounds.test.ts` checks it. */
const MAX_BYTES = 450 * 1024
const QUALITIES = [0.86, 0.8, 0.74, 0.68, 0.62, 0.56, 0.5, 0.44, 0.38]

/** The bytes of a `data:` URL. */
const bytesOf = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')

const only = process.argv.slice(2).map(Number)
const server = await createServer({ configFile: false, root: 'art', logLevel: 'error', server: { port: PORT, strictPort: true, fs: { allow: ['..'] } } })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.goto(`http://localhost:${PORT}/page.html`)
  await page.waitForFunction(() => typeof window.renderGround === 'function')
  mkdirSync(OUT, { recursive: true })
  for (const level of LEVELS.filter((l) => only.length === 0 || only.includes(l.number))) {
    const started = Date.now()
    const name = `level-${String(level.number).padStart(2, '0')}`
    let bytes: Buffer | null = null
    let used = 0
    for (const quality of QUALITIES) {
      bytes = bytesOf(await page.evaluate(({ n, q }) => window.renderGround(n, q), { n: level.number, q: quality }))
      used = quality
      if (bytes.length <= MAX_BYTES) break
    }
    if (!bytes || bytes.length > MAX_BYTES) throw new Error(`${name} is ${bytes?.length} bytes even at the lowest quality`)
    writeFileSync(`${OUT}/${name}.webp`, bytes)
    console.log(`${name}: ${Math.round(bytes.length / 1024)} KB at quality ${used}, ${Math.round((Date.now() - started) / 1000)} s`)
  }
} finally {
  await browser.close()
  await server.close()
}
