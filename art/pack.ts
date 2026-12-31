/**
 * Packs sprite frames into square-ish pages for a sprite sheet.
 *
 * Shelf packing: frames are placed tallest first, left to right along a
 * shelf, and a new shelf starts below when a row is full. It wastes a little
 * space next to short frames but is simple, fast and deterministic, which
 * keeps the committed sheets stable between runs.
 */

/** A frame to place: its name and size in pixels. */
export type FrameSize = { readonly name: string; readonly w: number; readonly h: number }

/** One packed page: its size and where each of its frames sits. */
export type Page = { w: number; h: number; frames: { name: string; x: number; y: number }[] }

/** Empty pixels around each frame, so neighbours never bleed into each other when the GPU samples them. */
const PADDING = 1

/** Places every frame on pages no wider or taller than `maxSide`; throws if a frame can't fit on any page. */
export function packFrames(sizes: readonly FrameSize[], maxSide: number): { pages: Page[] } {
  for (const s of sizes) {
    if (s.w + PADDING > maxSide || s.h + PADDING > maxSide) throw new Error(`Frame ${s.name} (${s.w}×${s.h}) is larger than a ${maxSide} px page`)
  }
  // Tallest first keeps each shelf's height close to its frames'; name breaks ties for a stable order.
  const order = [...sizes].sort((a, b) => b.h - a.h || b.w - a.w || (a.name < b.name ? -1 : 1))
  const pages: Page[] = []
  let page: Page | null = null
  let x = 0
  let y = 0
  let shelf = 0
  for (const s of order) {
    if (page && x + s.w + PADDING > maxSide) {
      y += shelf
      x = 0
      shelf = 0
    }
    if (!page || y + s.h + PADDING > maxSide) {
      page = { w: 0, h: 0, frames: [] }
      pages.push(page)
      x = 0
      y = 0
      shelf = 0
    }
    page.frames.push({ name: s.name, x, y })
    x += s.w + PADDING
    shelf = Math.max(shelf, s.h + PADDING)
    page.w = Math.max(page.w, x)
    page.h = Math.max(page.h, y + shelf)
  }
  return { pages }
}
