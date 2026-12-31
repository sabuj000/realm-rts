/**
 * `npm run art`: renders the sprite sheets from the models in `art/`.
 *
 * Starts Vite on `art/`, opens its render page in headless Chromium through
 * Playwright, asks it for every sheet it has models for, and writes the
 * pages and atlases to `assets/sprites/` and an unlabelled contact sheet to
 * `docs/images/contact-sheet.png`. Run it after changing a model, then
 * commit what it writes. Software rendering is used, so it works on machines
 * without a GPU; a full run takes a few minutes.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT = 'assets/sprites'
const PORT = 5183

/** The bytes of a `data:` URL. */
const bytesOf = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')

const server = await createServer({ configFile: false, root: 'art', logLevel: 'error', server: { port: PORT, strictPort: true, fs: { allow: ['..'] } } })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('page error:', e.message))
  await page.goto(`http://localhost:${PORT}/page.html`)
  await page.waitForFunction(() => typeof window.renderSheet === 'function')
  mkdirSync(OUT, { recursive: true })
  const sheets = await page.evaluate(() => window.availableSheets())
  for (const sheet of sheets) {
    const started = Date.now()
    const { pages, atlas } = await page.evaluate((s) => window.renderSheet(s), sheet)
    for (const old of readdirSync(OUT).filter((f) => f.startsWith(`${sheet}-`) || f === `${sheet}.json`)) rmSync(`${OUT}/${old}`)
    pages.forEach((url, i) => writeFileSync(`${OUT}/${sheet}-${i}.webp`, bytesOf(url)))
    writeFileSync(`${OUT}/${sheet}.json`, `${JSON.stringify(atlas, null, 1)}\n`)
    console.log(`${sheet}: ${pages.length} page(s) in ${Math.round((Date.now() - started) / 1000)} s`)
  }
  mkdirSync('docs/images', { recursive: true })
  writeFileSync('docs/images/contact-sheet.png', bytesOf(await page.evaluate(() => window.contactSheet())))
  console.log('contact sheet: docs/images/contact-sheet.png')
} finally {
  await browser.close()
  await server.close()
}
