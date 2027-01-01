/**
 * `npm run scenes`: renders the backdrop scenes (`art/scenes.ts`) behind the
 * menus and the opening story into `assets/scenes/<id>.webp`.
 *
 * Works like `npm run art`: Vite serves `art/`, headless Chromium renders
 * with software WebGL, and the pictures come back as WebP data URLs. Each is
 * written at the highest quality that keeps it within the size budget, so
 * the menus stay quick to load. Run it after changing a scene, look at the
 * pictures, then commit them.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { SCENE_IDS } from '../src/game/story.ts'

const OUT = 'assets/scenes'
const PORT = 5184
const WIDTH = 1920
const HEIGHT = 1080
/** Largest file allowed per scene; `tests/art/scenes.test.ts` checks it. */
const MAX_BYTES = 290 * 1024
const QUALITIES = [0.82, 0.76, 0.7, 0.64, 0.58, 0.52, 0.46, 0.4]

/** The bytes of a `data:` URL. */
const bytesOf = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')

const only = process.argv.slice(2)
const server = await createServer({ configFile: false, root: 'art', logLevel: 'error', server: { port: PORT, strictPort: true, fs: { allow: ['..'] } } })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.goto(`http://localhost:${PORT}/page.html`)
  await page.waitForFunction(() => typeof window.renderScene === 'function')
  mkdirSync(OUT, { recursive: true })
  for (const id of SCENE_IDS.filter((s) => only.length === 0 || only.includes(s))) {
    const started = Date.now()
    let bytes: Buffer | null = null
    let used = 0
    for (const quality of QUALITIES) {
      bytes = bytesOf(await page.evaluate(({ id, w, h, q }) => window.renderScene(id, w, h, q), { id, w: WIDTH, h: HEIGHT, q: quality }))
      used = quality
      if (bytes.length <= MAX_BYTES) break
    }
    if (!bytes || bytes.length > MAX_BYTES) throw new Error(`${id} is ${bytes?.length} bytes even at the lowest quality`)
    writeFileSync(`${OUT}/${id}.webp`, bytes)
    console.log(`${id}: ${Math.round(bytes.length / 1024)} KB at quality ${used}, ${Math.round((Date.now() - started) / 1000)} s`)
  }
} finally {
  await browser.close()
  await server.close()
}
