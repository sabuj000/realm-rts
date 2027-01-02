/**
 * Which ground a match draws under Detailed graphics: a campaign level's
 * picture baked by `npm run grounds`, or, for free play, a missing level
 * picture or one that failed to load, the ground painted in the browser
 * (`paint.ts`). Either way the land matches the ground model.
 */

import { TILE_PX } from '../coords.ts'

// Hashed URLs under the site's base path, found at build time, as the backdrops are.
const URLS = import.meta.glob<string>('../../../assets/grounds/*.webp', { query: '?url', import: 'default', eager: true })

/** Texture key the ground picture or painting is stored under. */
export const GROUND_KEY = 'ground'

/** Where a match's ground comes from. */
export type GroundSource = { readonly kind: 'image'; readonly url: string } | { readonly kind: 'paint' }

/** The ground for a level or free play; `loadFailed` means the level's picture did not load. */
export function groundSource(setup: { readonly kind: 'level'; readonly levelNumber: number } | { readonly kind: 'free' }, loadFailed: boolean): GroundSource {
  if (setup.kind === 'free' || loadFailed) return { kind: 'paint' }
  const url = URLS[`../../../assets/grounds/level-${String(setup.levelNumber).padStart(2, '0')}.webp`]
  return url ? { kind: 'image', url } : { kind: 'paint' }
}

/**
 * Pixels per tile of a painted ground: half a baked picture's. The painter's
 * smallest detail spans two of these, so the map, drawn at double size with
 * smoothing, looks almost the same, for a quarter of the painting and of the
 * texture upload; a 64×64 free-play start stays within its 1.5 s budget.
 */
export const PAINT_PX_PER_TILE = 16

/** The scale that stretches a ground texture `textureWidthPx` wide over a map `mapWidthTiles` tiles wide. */
export function groundScaleOf(textureWidthPx: number, mapWidthTiles: number): number {
  return (mapWidthTiles * TILE_PX) / textureWidthPx
}
