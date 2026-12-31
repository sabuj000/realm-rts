/**
 * Loads the sprite sheets made by `npm run art`: for each sheet, its atlas
 * JSON and every page image, then joins them into one texture per sheet
 * (`nature`, `buildings`, `units`) whose frames carry their anchors.
 *
 * The files are found with `import.meta.glob`, so the build gives them hashed
 * names under the site's base path and the page count can change without code
 * changes. That is also why the sheets are not loaded with Phaser's
 * `multiatlas`: it would ask for the pages by their unhashed names.
 */
import type Phaser from 'phaser'
import type { SheetName } from './frames.ts'

const JSON_URLS = import.meta.glob<string>('../../assets/sprites/*.json', { query: '?url', import: 'default', eager: true })
const PAGE_URLS = import.meta.glob<string>('../../assets/sprites/*.webp', { query: '?url', import: 'default', eager: true })

/** The sheets the game draws with. */
export const SHEETS: readonly SheetName[] = ['nature', 'buildings', 'units']

/** One page of a sheet's atlas, as `npm run art` writes it. */
type AtlasPage = { readonly image: string; readonly frames: readonly unknown[] }

const jsonKey = (sheet: SheetName): string => `sprites:${sheet}`
const pageKey = (sheet: SheetName, image: string): string => `sprites:${sheet}:${image}`

/** The URL a sprite file was built to, by its file name. */
function urlOf(urls: Record<string, string>, file: string): string | undefined {
  return Object.entries(urls).find(([path]) => path.endsWith(`/${file}`))?.[1]
}

/**
 * Queues every sheet's JSON on `scene`'s loader; once each JSON arrives, its
 * pages are queued too, so one loading pass fetches everything. A missing
 * file makes the loader report an error, which the scene treats as a failed
 * load.
 */
export function loadSprites(scene: Phaser.Scene): void {
  for (const sheet of SHEETS) {
    const url = urlOf(JSON_URLS, `${sheet}.json`)
    if (!url) {
      scene.load.emit('loaderror', { key: jsonKey(sheet) })
      continue
    }
    scene.load.json(jsonKey(sheet), url)
    scene.load.once(`filecomplete-json-${jsonKey(sheet)}`, (_key: string, _type: string, data: { textures?: AtlasPage[] }) => {
      for (const page of data.textures ?? []) {
        const image = urlOf(PAGE_URLS, page.image)
        if (image) scene.load.image(pageKey(sheet, page.image), image)
        else scene.load.emit('loaderror', { key: pageKey(sheet, page.image) })
      }
    })
  }
}

/**
 * Joins each loaded sheet's pages into one texture named after the sheet and
 * frees the page textures. Returns false when any sheet is incomplete, so the
 * game falls back to Simple graphics.
 */
export function buildSprites(scene: Phaser.Scene): boolean {
  for (const sheet of SHEETS) {
    const data = scene.cache.json.get(jsonKey(sheet)) as { textures?: AtlasPage[] } | undefined
    const pages = data?.textures ?? []
    if (pages.length === 0 || !pages.every((p) => scene.textures.exists(pageKey(sheet, p.image)))) return false
    if (scene.textures.exists(sheet)) continue // built by an earlier game this session
    const images = pages.map((p) => scene.textures.get(pageKey(sheet, p.image)).getSourceImage() as HTMLImageElement)
    scene.textures.addAtlasJSONArray(sheet, images, pages as unknown as object[])
    for (const p of pages) scene.textures.remove(pageKey(sheet, p.image))
  }
  return true
}
